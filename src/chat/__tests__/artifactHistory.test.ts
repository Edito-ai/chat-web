import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ARTIFACT_HISTORY_KEY, createArtifactHistory, type ArtifactHistoryContext } from '../artifactHistory'

// Explicit asynchronous traversal, rather than a synchronous history.back stub:
// a store change can race with popstate and router commits just as in the browser.
class Browser extends EventTarget {
  location = { href: 'http://localhost/chat' }
  entries = [{ state: { prior: true }, url: 'http://localhost/previous' }, { state: { __NA: true, tree: { chat: 1 }, unrelated: 'keep' }, url: this.location.href }] as { state: Record<string, unknown>; url: string }[]
  index = 1
  traversals: number[] = []
  media = Object.assign(new EventTarget(), { matches: true })
  width = 360
  matchMedia = vi.fn((query: string) => {
    this.media.matches = this.width <= Number(query.match(/max-width: (\d+)px/)?.[1])
    return this.media
  })
  history = {
    get state(): Record<string, unknown> { return browser.entries[browser.index].state },
    pushState: (state: Record<string, unknown>, _title: string, url?: string | URL | null) => {
      this.entries.splice(++this.index)
      this.entries.push({ state, url: url ? new URL(url, this.location.href).href : this.location.href })
      this.location.href = this.entries[this.index].url
    },
    replaceState: (state: Record<string, unknown>, _title: string, url?: string | URL | null) => {
      this.entries[this.index] = { state, url: url ? new URL(url, this.location.href).href : this.location.href }
      this.location.href = this.entries[this.index].url
    },
    back: () => { this.traversals.push(-1) },
  }
  flush() {
    const direction = this.traversals.shift()
    if (!direction) throw new Error('No pending traversal')
    this.index += direction
    this.location.href = this.entries[this.index].url
    this.dispatchEvent(Object.assign(new Event('popstate'), { state: this.history.state }))
  }
  back() { this.traversals.push(-1); this.flush() }
  forward() { this.traversals.push(1); this.flush() }
  resize(width: number | boolean) {
    this.width = typeof width === 'boolean' ? (width ? 360 : 1440) : width
    const query = this.matchMedia.mock.calls.at(-1)?.[0] ?? ''
    this.media.matches = this.width <= Number(query.match(/max-width: (\d+)px/)?.[1])
    this.media.dispatchEvent(new Event('change'))
  }
}

let browser: Browser
let context: ArtifactHistoryContext
let controller: ReturnType<typeof createArtifactHistory>
const open = (id = 'video-1') => { context.openId = id; controller.sync() }
const close = () => { context.openId = null; controller.sync() }
const marker = () => browser.history.state[ARTIFACT_HISTORY_KEY]

beforeEach(() => {
  browser = new Browser()
  context = { userId: 'user-1', chatId: 'chat-1', artifactIds: ['video-1', 'video-2', 'clips', 'frames', 'look', 'seen'], openId: null }
  controller = createArtifactHistory(browser as unknown as Window, () => context, (id) => { context.openId = id; controller.sync() })
  controller.attach()
})

describe('mobile artifact history ownership', () => {
  it.each([360, 390, 768, 820, 1024, 1279])('Back/Forward and close own exactly one preview entry at %ipx', (width) => {
    browser.resize(width)
    open()
    expect(marker()).toMatchObject({ chatId: 'chat-1', artifactId: 'video-1' })
    browser.back()
    expect(context.openId).toBeNull()
    expect(browser.location.href).toBe('http://localhost/chat')
    browser.forward()
    expect(context.openId).toBe('video-1')
    close(); browser.flush()
    expect(browser.index).toBe(1)
    expect(browser.entries).toHaveLength(3)
  })
  it('adds one entry, preserving opaque Next/router and unrelated state', () => {
    open()
    controller.sync()
    expect(browser.entries).toHaveLength(3)
    expect(browser.history.state).toMatchObject({ __NA: true, tree: { chat: 1 }, unrelated: 'keep' })
    expect(marker()).toMatchObject({ version: 1, userId: 'user-1', chatId: 'chat-1', artifactId: 'video-1' })
  })

  it('Back closes the panel and Forward reopens its matching existing entry without pushing', () => {
    open(); browser.back()
    expect(context.openId).toBeNull()
    expect(browser.location.href).toBe('http://localhost/chat')
    browser.forward()
    expect(context.openId).toBe('video-1')
    expect(browser.entries).toHaveLength(3)
    expect(browser.index).toBe(2)
  })

  it('X/store close consumes the entry once; next Back reaches the previous page', () => {
    open(); close(); close()
    expect(browser.traversals).toEqual([-1])
    browser.flush(); browser.back()
    expect(browser.location.href).toBe('http://localhost/previous')
  })

  it('three open/close cycles reuse the forward slot rather than accumulating entries', () => {
    for (let i = 0; i < 3; i++) { open(); close(); browser.flush() }
    expect(browser.entries).toHaveLength(3)
    expect(browser.index).toBe(1)
  })

  it('version and kind switches update the owned entry instead of pushing', () => {
    for (const id of context.artifactIds) open(id)
    expect(browser.entries).toHaveLength(3)
    expect(marker()).toMatchObject({ artifactId: 'seen' })
  })

  it('serializes rapid close/reopen until the asynchronous Back completes', () => {
    open(); close(); open('video-2')
    expect(browser.entries).toHaveLength(3)
    browser.flush()
    expect(context.openId).toBe('video-2')
    expect(marker()).toMatchObject({ artifactId: 'video-2' })
    expect(browser.entries).toHaveLength(3)
  })

  it('discards a queued reopen if the chat changes before popstate arrives', () => {
    open(); close(); open('video-2')
    context.chatId = 'chat-2'; controller.sync(); browser.flush()
    expect(context.openId).toBeNull()
    expect(browser.index).toBe(1)
    expect(marker()).toBeUndefined()
  })

  it.each(['chat', 'user', 'deletion'] as const)('closes and consumes on %s changes; stale Forward does not resurrect it', (kind) => {
    open()
    if (kind === 'chat') context.chatId = 'chat-2'
    if (kind === 'user') context.userId = null
    if (kind === 'deletion') context.artifactIds = ['video-2']
    controller.sync()
    expect(context.openId).toBeNull()
    browser.flush(); browser.forward()
    expect(context.openId).toBeNull()
    expect(browser.traversals).toEqual([-1])
    browser.flush()
    expect(browser.index).toBe(1)
    expect(browser.traversals).toEqual([])
  })

  it('new chat/removed messages close through the same store path', () => {
    open(); context.chatId = null; context.artifactIds = []; controller.sync(); browser.flush()
    expect(context.openId).toBeNull()
    expect(browser.index).toBe(1)
  })

  it.each([1280, 1440])('leaves desktop open/close and Back behavior untouched at %ipx', (width) => {
    browser.resize(width); open()
    expect(browser.entries).toHaveLength(2)
    close()
    expect(browser.traversals).toEqual([])
    browser.back()
    expect(browser.location.href).toBe('http://localhost/previous')
  })

  it('consumes the mobile entry on desktop resize, keeps the panel, and owns one entry on return', () => {
    browser.resize(1279); open(); browser.resize(1280); browser.flush()
    expect(context.openId).toBe('video-1')
    expect(browser.index).toBe(1)
    browser.resize(1279)
    expect(browser.index).toBe(2)
    expect(browser.entries).toHaveLength(3)
  })

  it('does not reopen a mobile Forward entry on desktop', () => {
    open(); browser.back(); browser.resize(false); browser.forward()
    expect(context.openId).toBeNull()
    browser.flush()
    expect(browser.index).toBe(1)
  })

  it('does not close a desktop panel on an unrelated same-document traversal', () => {
    browser.resize(false)
    browser.history.pushState({ __NA: true, unrelated: true }, '', '/chat')
    open(); browser.back()
    expect(context.openId).toBe('video-1')
    expect(browser.traversals).toEqual([])
  })

  it('ignores malformed and unrelated history markers', () => {
    browser.history.replaceState({ __NA: true, [ARTIFACT_HISTORY_KEY]: { version: 999 }, other: 'keep' }, '', '/chat')
    open()
    expect(browser.history.state).toMatchObject({ other: 'keep' })
    expect(marker()).toMatchObject({ version: 1, artifactId: 'video-1' })
  })

  it('coalesces a route push with the sheet entry; Back goes directly to the chat', () => {
    open()
    browser.history.pushState({ __NA: true, tree: { route: 2 }, unrelated: 'next' }, '', '/next')
    expect(context.openId).toBeNull()
    expect(browser.entries).toHaveLength(3)
    expect(marker()).toBeUndefined()
    expect(browser.history.state).toMatchObject({ __NA: true, tree: { route: 2 }, unrelated: 'next' })
    controller.detach(); browser.back()
    expect(browser.location.href).toBe('http://localhost/chat')
    browser.back()
    expect(browser.location.href).toBe('http://localhost/previous')
  })

  it('route replace consumes the sheet before replacing the underlying chat, even after unmount', () => {
    open(); browser.history.replaceState({ __NA: true, tree: { route: 2 } }, '', '/next')
    controller.detach(); browser.flush()
    expect(browser.location.href).toBe('http://localhost/next')
    expect(marker()).toBeUndefined()
    browser.back()
    expect(browser.location.href).toBe('http://localhost/previous')
  })

  it('revokes the old Forward sheet when its underlying route was replaced', () => {
    open(); browser.history.replaceState({ __NA: true }, '', '/next'); browser.flush()
    browser.forward()
    expect(context.openId).toBeNull()
    browser.flush()
    expect(browser.location.href).toBe('http://localhost/next')
    expect(browser.traversals).toEqual([])
  })

  it('reconciles the public router after a queued route write to override an earlier Next pop listener', () => {
    controller.detach()
    const restore = vi.fn()
    controller = createArtifactHistory(browser as unknown as Window, () => context, (id) => { context.openId = id }, restore)
    controller.attach(); open()
    browser.history.replaceState({ __NA: true }, '', '/next'); controller.detach(); browser.flush()
    expect(restore).toHaveBeenCalledOnce()
    expect(restore).toHaveBeenCalledWith('http://localhost/next')
  })

  it('queues a route push while a close is pending instead of letting Back undo it', () => {
    open(); close()
    browser.history.pushState({ __NA: true }, '', '/next')
    controller.detach(); browser.flush()
    expect(browser.location.href).toBe('http://localhost/next')
    browser.back()
    expect(browser.location.href).toBe('http://localhost/chat')
  })

  it('a real traversal wins over a pending reopen without stale selection writes', () => {
    open(); close(); open('video-2')
    browser.traversals[0] = -2
    browser.flush()
    expect(browser.location.href).toBe('http://localhost/previous')
    expect(context.openId).toBeNull()
    expect(browser.entries).toHaveLength(3)
  })

  it('preserves markers through same-URL Next state refreshes', () => {
    open(); browser.history.replaceState({ __NA: true, tree: { updated: true } }, '', '/chat')
    expect(marker()).toMatchObject({ artifactId: 'video-1' })
    close(); browser.flush()
    expect(browser.index).toBe(1)
  })

  it('attach/detach/attach does not duplicate entries or listeners, and cleanup never navigates', () => {
    open()
    const originalBack = vi.spyOn(browser.history, 'back')
    controller.detach(); controller.attach(); controller.sync()
    expect(browser.entries).toHaveLength(3)
    controller.detach()
    expect(originalBack).not.toHaveBeenCalled()
    const off = vi.spyOn(browser, 'removeEventListener')
    controller.detach()
    expect(off).toHaveBeenCalledWith('popstate', expect.any(Function), true)
  })

  it('removes the one-shot completion listener after pending unmount and can register again', () => {
    open(); close()
    const off = vi.spyOn(browser, 'removeEventListener')
    controller.detach(); browser.flush()
    expect(off).toHaveBeenCalledWith('popstate', expect.any(Function), true)
    controller.attach(); open(); browser.back()
    expect(context.openId).toBeNull()
  })
})

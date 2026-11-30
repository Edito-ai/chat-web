// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QUEUE_NOTICE_AFTER_MS, QueueNotice, SoftwareBanner } from '../SoftwareNotice'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
let host: HTMLDivElement
let root: Root

const on = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const show = (el: ReturnType<typeof createElement>) => act(async () => root.render(el))
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))
const queued = { status: 'queued', message: 'Waiting for its turn' }

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('software banner', () => {
  it('links to the download on Windows and stays closed once closed', async () => {
    on(WINDOWS)
    await show(createElement(SoftwareBanner))
    expect(find('software-banner-download')?.getAttribute('href')).toMatch(/\/download$/)
    await act(async () => find('software-banner-close')!.click())
    expect(find('software-banner')).toBeNull()
    expect(sessionStorage.getItem('edito.chat-web.software-banner.closed')).toBe('1')
  })

  it('is not shown where the software cannot run', async () => {
    on(MAC)
    await show(createElement(SoftwareBanner))
    expect(find('software-banner')).toBeNull()
  })
})

describe('queue notice', () => {
  it('shows only after a real wait, and goes when the edit starts', async () => {
    on(WINDOWS)
    await show(createElement(QueueNotice, queued))
    await wait(QUEUE_NOTICE_AFTER_MS - 1)
    expect(find('software-queue')).toBeNull()
    await wait(1)
    expect(find('software-queue-download')).not.toBeNull()
    await show(createElement(QueueNotice, { status: 'running', message: 'Cutting the pauses' }))
    expect(find('software-queue')).toBeNull()
  })

  it('says nothing while a worker is only starting, or on a Mac', async () => {
    on(WINDOWS)
    await show(createElement(QueueNotice, { status: 'queued', message: 'Starting a worker' }))
    await wait(QUEUE_NOTICE_AFTER_MS * 2)
    expect(find('software-queue')).toBeNull()
    on(MAC)
    await show(createElement(QueueNotice, { ...queued, key: 'mac' }))
    await wait(QUEUE_NOTICE_AFTER_MS * 2)
    expect(find('software-queue')).toBeNull()
  })
})

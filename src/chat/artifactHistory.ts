/** One mobile sheet entry, on top of the existing Next.js route entry. */
export const ARTIFACT_HISTORY_KEY = '__editoChatArtifact'
const BASE_KEY = '__editoChatArtifactBase'
const documentOwner = Math.random().toString(36).slice(2)

interface Entry {
  version: 1
  owner: string
  base: string
  userId: string | null
  chatId: string | null
  artifactId: string
  url: string
  revoked?: true
}

export interface ArtifactHistoryContext {
  active?: boolean
  userId: string | null
  chatId: string | null
  artifactIds: readonly string[]
  openId: string | null
}

type HistoryWrite = History['pushState']
type Navigation = { write: HistoryWrite; data: unknown; title: string; url: string }

function entryOf(state: unknown): Entry | null {
  const e = (state as Record<string, unknown> | null)?.[ARTIFACT_HISTORY_KEY] as Partial<Entry> | undefined
  return e?.version === 1 && typeof e.owner === 'string' && typeof e.base === 'string' &&
    typeof e.artifactId === 'string' && typeof e.url === 'string' &&
    (e.userId === null || typeof e.userId === 'string') && (e.chatId === null || typeof e.chatId === 'string')
    ? e as Entry : null
}

function withoutEntry(state: unknown): Record<string, unknown> {
  const copy = { ...(state as Record<string, unknown> | null) }
  delete copy[ARTIFACT_HISTORY_KEY]
  delete copy[BASE_KEY]
  return copy
}

/**
 * Scoped to the mounted chat. All close sources still use the existing artifact store.
 * History writes use Next's installed methods and retain its opaque router state.
 * A route push replaces the sheet entry: [previous, chat, sheet] -> [previous, chat, route].
 * A route replace first consumes the sheet, then replaces the chat entry.
 */
export function createArtifactHistory(
  win: Window,
  read: () => ArtifactHistoryContext,
  select: (id: string | null) => void,
  restoreRoute?: (url: string) => void,
) {
  const history = win.history
  const media = win.matchMedia('(max-width: 1279px)')
  let push = history.pushState
  let replace = history.replaceState
  let attached = false
  let listening = false
  let changing = false
  let pending: { entry: Entry; navigation?: Navigation } | null = null

  const currentEntry = () => entryOf(history.state)
  const owned = (entry: Entry | null): entry is Entry => entry?.owner === documentOwner
  const valid = (e: Entry, c: ArtifactHistoryContext) => !e.revoked && media.matches && e.owner === documentOwner &&
    e.url === win.location.href && e.userId === c.userId && e.chatId === c.chatId && c.artifactIds.includes(e.artifactId)
  const setSelection = (id: string | null) => {
    changing = true
    try { select(id) } finally { changing = false }
  }
  const revoke = (e: Entry) => replace.call(history, { ...history.state, [ARTIFACT_HISTORY_KEY]: { ...e, revoked: true } }, '')
  const consume = (entry: Entry, navigation?: Navigation) => {
    if (pending) {
      if (navigation) pending.navigation = navigation
      return
    }
    pending = { entry, navigation }
    history.back()
  }

  const sync = () => {
    if (!attached || changing) return
    const c = read()
    if (pending) {
      if (pending.entry.userId !== c.userId || pending.entry.chatId !== c.chatId ||
        (c.openId !== null && !c.artifactIds.includes(c.openId))) setSelection(null)
      return
    }
    if (c.active === false) return
    const e = currentEntry()
    const id = c.openId && c.artifactIds.includes(c.openId) ? c.openId : null
    // A chat/user change cannot transfer ownership of an already-open sheet.
    if (owned(e) && (e.userId !== c.userId || e.chatId !== c.chatId || !c.artifactIds.includes(e.artifactId))) {
      setSelection(null)
      consume(e)
      return
    }
    if (!media.matches || !id) {
      if (owned(e) && e.url === win.location.href) consume(e)
      return
    }
    if (owned(e) && e.url === win.location.href) {
      if (e.artifactId !== id) replace.call(history, { ...history.state, [ARTIFACT_HISTORY_KEY]: { ...e, artifactId: id } }, '')
      return
    }
    const base = `${documentOwner}:${Math.random().toString(36).slice(2)}`
    replace.call(history, { ...withoutEntry(history.state), [BASE_KEY]: base }, '')
    const entry: Entry = { version: 1, owner: documentOwner, base, userId: c.userId, chatId: c.chatId, artifactId: id, url: win.location.href }
    push.call(history, { ...history.state, [ARTIFACT_HISTORY_KEY]: entry }, '')
  }

  const onPop = (event: PopStateEvent) => {
    const e = entryOf(event.state)
    if (pending) {
      const completion = pending
      pending = null
      // Only suppress Next's restore for the exact underlying entry of our sheet.
      if (event.state?.[BASE_KEY] === completion.entry.base && win.location.href === completion.entry.url) {
        event.stopImmediatePropagation()
        if (completion.navigation) {
          const n = completion.navigation
          n.write.call(history, withoutEntry(n.data), n.title, n.url)
          // Next's earlier popstate listener may already have queued the base
          // route's UI. Reconcile through the public router, without another push.
          restoreRoute?.(n.url)
        } else sync() // a rapid reopen waits until Back has actually finished
      } else if (attached) setSelection(null) // a real navigation wins over a queued UI change
      if (!attached) {
        win.removeEventListener('popstate', onPop, true)
        listening = false
      }
      return
    }
    if (!attached) return
    if (e) {
      // A traversal can remount the chat. Let Next render it, then resume()
      // validates the marker against that chat's actual artifacts.
      if (read().active === false && !e.revoked) return
      if (valid(e, read())) {
        event.stopImmediatePropagation()
        setSelection(e.artifactId) // Forward owns this entry already: never push again
      } else {
        // A stale Forward entry cannot resurrect another chat, deleted artifact, or mobile sheet on desktop.
        event.stopImmediatePropagation()
        setSelection(null)
        consume(e)
      }
    } else if (media.matches) setSelection(null) // Leave desktop same-document Back behavior alone.
  }

  const write = (replacing: boolean): HistoryWrite => function (data, title, url) {
    const original = replacing ? replace : push
    const target = new URL(url == null ? win.location.href : String(url), win.location.href).href
    const e = currentEntry()
    const navigation = { write: original, data, title, url: target }
    if (pending && target !== pending.entry.url) {
      if (owned(e)) revoke(e)
      pending.navigation = navigation
      setSelection(null)
      return
    }
    if (owned(e) && target !== e.url) {
      setSelection(null)
      if (replacing) {
        // The underlying chat is being replaced. Its old Forward sheet must not
        // reopen with an X that would then navigate to a different base route.
        revoke(e)
        consume(e, navigation)
      }
      else replace.call(history, withoutEntry(data), title, url)
      return
    }
    // Next may refresh its state for the same URL. Keep the sheet/base marker until it is consumed.
    const state = owned(e) && replacing ? { ...data, [BASE_KEY]: e.base, [ARTIFACT_HISTORY_KEY]: e } : data
    original.call(history, state, title, url)
  }
  const pushState = write(false)
  const replaceState = write(true)

  const listen = () => {
    if (!listening) {
      win.addEventListener('popstate', onPop, true)
      listening = true
    }
  }
  const resume = () => {
    if (!attached) return
    const e = currentEntry()
    if (e && valid(e, read())) setSelection(e.artifactId)
    else if (e) consume(e)
    sync()
  }

  return {
    sync,
    listen,
    resume,
    attach() {
      if (attached) return
      attached = true
      // Listen before Next, but capture its history wrappers after its effect.
      push = history.pushState
      replace = history.replaceState
      listen()
      media.addEventListener('change', sync)
      history.pushState = pushState
      history.replaceState = replaceState
      if (read().active !== false) resume()
    },
    detach() {
      attached = false
      media.removeEventListener('change', sync)
      if (history.pushState === pushState) history.pushState = push
      if (history.replaceState === replaceState) history.replaceState = replace
      // Never navigate from unmount/StrictMode cleanup. An already-requested Back may
      // finish after unmount; retain only its one-shot completion listener until then.
      if (!pending) {
        win.removeEventListener('popstate', onPop, true)
        listening = false
      }
    },
  }
}

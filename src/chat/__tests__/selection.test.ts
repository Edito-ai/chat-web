// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { useAuth } from '@/auth/authStore'
import { setChatApi, type ChatJobWire } from '../chatApi'
import { stopPolling, useChat } from '../chatStore'
import { httpHistoryApi, setHistoryApi, type HistoryApi } from '../history'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const user = { id: 'u1', email: 'a@example.test', name: null }
const job = (id: string): ChatJobWire => ({
  id, state: 'complete', turn: 1, projectId: `project-${id}`, canFollowUp: true,
  turns: [{ turn: 1, prompt: `prompt-${id}`, reply: `reply-${id}`, state: 'complete' }],
})
let pending: Record<string, ReturnType<typeof deferred<ChatJobWire>>>
let getJob: Mock<HistoryApi['get']>

beforeEach(() => {
  localStorage.clear()
  useAuth.setState({ status: 'authenticated', user })
  useChat.getState().reset()
  pending = { A: deferred(), B: deferred(), C: deferred() }
  // Intentionally ignores abort: guards must also handle an adapter that returns after cancellation.
  getJob = vi.fn((id: string, _signal?: AbortSignal) => pending[id]!.promise)
  setHistoryApi({ ...httpHistoryApi, get: getJob, list: async () => [] })
  useChat.setState({ jobId: 'A', userId: user.id, messages: [{ id: 'a', role: 'user', text: 'previous A', attachments: [] }] })
})
afterEach(() => {
  useChat.getState().reset()
  stopPolling()
  setHistoryApi(null)
  setChatApi(null)
})

describe('selected conversation loading', () => {
  it('selects B immediately, hides A, and does not mark send/upload busy', async () => {
    const request = useChat.getState().openJob('B')
    expect(getJob).toHaveBeenCalledWith('B', expect.any(AbortSignal))
    expect(useChat.getState()).toMatchObject({ jobId: 'B', messages: [], loadingJobId: 'B', busy: false })
    expect(await useChat.getState().send('cannot send during selection')).toBeNull()
    expect(useChat.getState().messages).toEqual([])
    pending.B!.resolve(job('B'))
    await request
    expect(useChat.getState()).toMatchObject({ jobId: 'B', loadingJobId: null, projectId: 'project-B' })
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'prompt-B' })
  })

  it('rapid B then C keeps C loading when stale B succeeds, then renders C', async () => {
    const b = useChat.getState().openJob('B')
    const c = useChat.getState().openJob('C')
    expect(getJob.mock.calls[0]![1]?.aborted).toBe(true)
    pending.B!.resolve(job('B'))
    await b
    expect(useChat.getState()).toMatchObject({ jobId: 'C', messages: [], loadingJobId: 'C' })
    pending.C!.resolve(job('C'))
    await c
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'prompt-C' })
  })

  it.each(['success', 'failure'])('a stale %s/finally cannot overwrite already loaded C', async (outcome) => {
    const b = useChat.getState().openJob('B')
    const c = useChat.getState().openJob('C')
    pending.C!.resolve(job('C'))
    await c
    if (outcome === 'failure') pending.B!.reject(new Error('old error'))
    else pending.B!.resolve(job('B'))
    await b
    expect(useChat.getState()).toMatchObject({ jobId: 'C', actionError: null, loadingJobId: null })
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'prompt-C' })
  })

  it('failed B reports the error under selection B without restoring A', async () => {
    const request = useChat.getState().openJob('B')
    const error = new Error('unavailable')
    pending.B!.reject(error)
    await request
    expect(useChat.getState()).toMatchObject({ jobId: 'B', messages: [], actionError: error, loadingJobId: null })
  })

  it.each(['reset', 'startFresh', 'newChat', 'logout', 'account change'] as const)('invalidates pending selection on %s', async (action) => {
    const request = useChat.getState().openJob('B')
    if (action === 'logout') useAuth.getState().logout()
    else if (action === 'account change') {
      useAuth.setState({ user: { ...user, id: 'u2' } })
      useAuth.setState({ user }) // Returning to the same account must not revive its old request.
    } else await useChat.getState()[action]()
    pending.B!.resolve(job('B'))
    await request
    expect(useChat.getState()).toMatchObject({ jobId: null, messages: [], loadingJobId: null, actionError: null })
  })

  it('reset also suppresses a late failure and finally', async () => {
    const request = useChat.getState().openJob('B')
    useChat.getState().reset()
    pending.B!.reject(new Error('late failure'))
    await request
    expect(useChat.getState()).toMatchObject({ jobId: null, actionError: null, loadingJobId: null })
  })

  it('reload resume fetches full details, keeps the same chat while pending, and retains its queue', async () => {
    useChat.setState({ queue: [{ id: 'q', text: 'next' }] })
    const refresh = useChat.getState().resume()
    expect(getJob).toHaveBeenCalledWith('A', expect.any(AbortSignal))
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'previous A' })
    pending.A!.resolve(job('A'))
    await refresh
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'prompt-A' })
    expect(useChat.getState().queue).toEqual([{ id: 'q', text: 'next' }])
  })

  it('a reload response cannot overwrite a newly selected chat', async () => {
    const refresh = useChat.getState().resume()
    const selection = useChat.getState().openJob('C')
    pending.C!.resolve(job('C'))
    await selection
    pending.A!.resolve(job('A'))
    await refresh
    expect(useChat.getState()).toMatchObject({ jobId: 'C', loadingJobId: null })
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'prompt-C' })
  })

  it('failed reload keeps its own cached conversation without adding a new error', async () => {
    const refresh = useChat.getState().resume()
    pending.A!.reject(new Error('offline'))
    await refresh
    expect(useChat.getState()).toMatchObject({ jobId: 'A', actionError: null, loadingJobId: null })
    expect(useChat.getState().messages[0]).toMatchObject({ text: 'previous A' })
  })

  it('a history response from the signed-out account cannot repopulate the sidebar', async () => {
    const rows = deferred<ChatJobWire[]>()
    setHistoryApi({ ...httpHistoryApi, list: () => rows.promise })
    const request = useChat.getState().loadHistory()
    useAuth.setState({ user: null, status: 'unauthenticated' })
    useAuth.setState({ user, status: 'authenticated' })
    rows.resolve([{ ...job('A'), title: 'old history' }])
    await request
    expect(useChat.getState()).toMatchObject({ history: [], historyState: 'idle' })
  })
})

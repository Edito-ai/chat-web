import { apiClient } from '@/lib/apiClient'
import { newAssistant } from './chatState'
import { turnResult } from './versions'
import { toActivity, toSnapshot, type ChatJobWire, toSuggestions } from './chatApi'
import type { ChatAssistantMessage, ChatMessage } from './chatTypes'

export type HistoryStatus = 'running' | 'complete' | 'failed'

export interface HistoryItem {
  jobId: string
  title: string
  status: HistoryStatus
  /** Epoch ms of the job's creation: groups the list. */
  createdAt: number
  /** Epoch ms of the last change: the time shown. */
  updatedAt: number
  /** Pinned to the top of the list. */
  pinned: boolean
  /** Made from our sample video. */
  sample?: boolean
}

export type HistoryGroupId = 'pinned' | 'today' | 'yesterday' | 'week' | 'older'
export const GROUP_ORDER: readonly HistoryGroupId[] = ['pinned', 'today', 'yesterday', 'week', 'older']

const MAX_TITLE = 60

/** One-line list label from a prompt; '' when there is nothing to show. */
export function deriveTitle(prompt: string | null | undefined, max = MAX_TITLE): string {
  const text = (prompt ?? '').replace(/\s+/g, ' ').trim()
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

export function historyStatus(state: string | undefined): HistoryStatus {
  if (state === 'complete') return 'complete'
  if (state === 'failed' || state === 'cancelled') return 'failed'
  return 'running'
}

/** Wire job -> list row. The backend title wins; the first turn's prompt is the fallback. */
export function toHistoryItem(w: ChatJobWire): HistoryItem {
  const created = Date.parse(w.createdAt ?? '')
  const updated = Date.parse(w.updatedAt ?? '')
  const createdAt = Number.isFinite(created) ? created : Number.isFinite(updated) ? updated : 0
  return {
    jobId: w.id,
    title: deriveTitle(w.title ?? w.turns?.[0]?.prompt),
    status: historyStatus(w.state),
    createdAt,
    updatedAt: Number.isFinite(updated) ? updated : createdAt,
    pinned: w.pinned === true,
    ...(w.sample === true ? { sample: true } : {}),
  }
}

const startOfDay = (t: number): number => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function groupOf(createdAt: number, now: number): HistoryGroupId {
  const today = startOfDay(now)
  if (createdAt >= today) return 'today'
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (createdAt >= yesterday.getTime()) return 'yesterday'
  const week = new Date(today)
  week.setDate(week.getDate() - 7)
  return createdAt >= week.getTime() ? 'week' : 'older'
}

/**
 * Pinned chats first (in the order the server sent them: newest pin first), then the rest newest first, split into
 * Today / Yesterday / Previous 7 days / Older. A pinned chat is shown once, in Pinned. Empty groups are left out.
 */
export function groupHistory(
  items: readonly HistoryItem[],
  now: number,
): { id: HistoryGroupId; items: HistoryItem[] }[] {
  const pinned = items.filter((i) => i.pinned)
  // a chat moves up when it was last touched (a new turn, a re-edit), not when it was first made
  const rest = items.filter((i) => !i.pinned).sort((a, b) => b.updatedAt - a.updatedAt)
  return GROUP_ORDER.map((id) => ({
    id,
    items: id === 'pinned' ? pinned : rest.filter((i) => groupOf(i.updatedAt, now) === id),
  })).filter((g) => g.items.length > 0)
}

/**
 * Rebuilds a conversation from one full job: a user + assistant message per recorded turn, then the turn still
 * running (if any). Every finished turn gets its own video, when the backend keeps one per turn.
 */
export function rebuildMessages(w: ChatJobWire): ChatMessage[] {
  const snap = toSnapshot(w)
  const current = w.turn ?? 1
  const out: ChatMessage[] = []
  for (const t of w.turns ?? []) {
    out.push({
      id: `${w.id}:${t.turn}:u`, role: 'user', text: t.prompt, attachments: t.attachments ?? [],
      ...((t.edits?.length ?? 0) > 0 ? { edited: true } : {}),
    })
    out.push({
      ...newAssistant(`${w.id}:${t.turn}:a`, w.id, t.turn),
      status: t.state === 'complete' ? 'complete' : t.state === 'cancelled' ? 'cancelled' : 'failed',
      reply: t.reply ?? null,
      progress: 1,
      durationSec: t.durationSec ?? null,
      kind: t.kind,
      suggestions: toSuggestions(t.suggestions),
      ...(t.feedback ? { feedback: t.feedback } : {}),
      // each turn keeps its own steps ("thinking") and its error, so an earlier turn reads as it did while it ran
      ...(t.activity?.length ? { activity: toActivity(t.activity) } : {}),
      ...(t.state === 'failed' && t.error ? { error: t.error } : {}),
    })
  }
  const last = out[out.length - 1]
  if (!(last?.role === 'assistant' && last.turn === current)) {
    // The turn that is running now. Its prompt is only known for the first turn (it is the job's title).
    const prompt = current === 1 ? (w.title ?? '') : ''
    if (prompt) out.push({ id: `${w.id}:${current}:u`, role: 'user', text: prompt, attachments: [] })
    out.push(newAssistant(`${w.id}:${current}:a`, w.id, current))
  }
  // an open question (asked before the work started, or while it runs) stays on the newest turn after a reload
  const question = w.remote ? null : (snap.question ?? null)
  return out.map((m): ChatMessage => {
    // an earlier finished turn plays its own video (the newest result tells where the chat's videos are)
    if (m.role === 'assistant' && m.turn !== current && m.status === 'complete' && m.kind !== 'chat' && m.kind !== 'clips' && snap.result) {
      const result = turnResult(snap.result, current, m.turn)
      return result ? { ...m, result } : m
    }
    if (m.role !== 'assistant' || m.turn !== current) return m
    const a: ChatAssistantMessage = { ...m, question }
    if (snap.status === 'complete' && (snap.result || snap.kind === 'chat' || snap.kind === 'clips')) {
      return {
        ...a, status: 'complete', result: snap.result ?? null, reply: snap.reply ?? a.reply,
        durationSec: snap.durationSec ?? a.durationSec ?? null, timings: snap.stageTimings, activity: snap.activity,
        startedAt: snap.startedAt ?? null, finishedAt: snap.updatedAt ?? null, analysis: snap.analysis ?? null,
        kind: snap.kind ?? a.kind, suggestions: snap.suggestions ?? a.suggestions,
        ...(snap.clips ? { clips: snap.clips, source: snap.source ?? null } : {}),
      }
    }
    if (snap.status === 'running' || snap.status === 'queued') {
      return {
        ...a, status: snap.status, stage: snap.stage, progress: snap.progress, message: snap.message,
        timings: snap.stageTimings, activity: snap.activity, startedAt: snap.startedAt ?? null, kind: snap.kind ?? a.kind,
        analysis: snap.analysis ?? null,
      }
    }
    return a.status === 'failed' ? { ...a, error: snap.error } : a
  })
}

// --- network (kept apart from ChatApi so existing fakes of that seam are untouched) ---------------------------------

export interface HistoryApi {
  list(limit: number, signal?: AbortSignal): Promise<ChatJobWire[]>
  get(jobId: string, signal?: AbortSignal): Promise<ChatJobWire>
  /** Pin a chat to the top of the list, or unpin it. */
  pin(jobId: string, pinned: boolean): Promise<void>
  /** Delete a chat. The videos stay in the library. */
  remove(jobId: string): Promise<void>
}

export const httpHistoryApi: HistoryApi = {
  list: async (limit, signal) => (await apiClient.get(`/chat/jobs?limit=${limit}`, { signal })) as ChatJobWire[],
  get: async (jobId, signal) =>
    (await apiClient.get(`/chat/jobs/${encodeURIComponent(jobId)}`, { signal })) as ChatJobWire,
  pin: async (jobId, pinned) => {
    await apiClient.put(`/chat/jobs/${encodeURIComponent(jobId)}/pin`, { pinned })
  },
  remove: async (jobId) => {
    await apiClient.delete(`/chat/jobs/${encodeURIComponent(jobId)}`)
  },
}

let current: HistoryApi | null = null
export const getHistoryApi = (): HistoryApi => (current ??= httpHistoryApi)
export const setHistoryApi = (api: HistoryApi | null): void => {
  current = api
}

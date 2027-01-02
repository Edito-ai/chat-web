import { useAuth as mutationAuth } from '@/auth/authStore'
import { logActivity as logEditActivity } from '@/lib/activity'
import { apiClient, ApiError } from '@/lib/apiClient'
import { toClips, toClipsSource } from './clips'
import type { ActivityEvent, ChatAnalysis, ChatApi, ChatQuestion, ChatJobSnapshot, ChatJobStatus, FramesReview, LivePlayer, LookChoice, StageEvent, ChatSuggestion } from './chatTypes'

/** The adapter the chat store talks to: the real `/chat/*` backend. Tests inject their own via `setChatApi`. */

/** The wire shape of `ChatJobOut`; only the fields the screen uses. Unknown fields are ignored. */
export interface ChatJobWire {
  id: string
  videoIds?: string[]
  reel?: boolean
  /** Made from our sample video, not the person's own. */
  sample?: boolean
  state?: string
  message?: string | null
  progress?: number | null
  turn?: number
  reply?: string | null
  previewUrl?: string | null
  changePreview?: { kind: string; originalUrl: string; baseTurn: number }
  downloadUrl?: string | null
  downloadFilename?: string | null
  styleReuse?: 'enabled' | 'control'
  videoReadyAt?: number
  error?: string | null
  canFollowUp?: boolean
  /** Made with this account on the other server (`prod` / `dev`): read only here. */
  remote?: string | null
  projectId?: string
  title?: string | null
  stageTimings?: { state: string; stage?: string | null; at: string }[]
  kind?: string
  /** Waiting for the answer about where an attached picture goes. */
  placementOpen?: boolean
  placementQuestion?: string | null
  /** Pinned to the top of the chat list. */
  pinned?: boolean
  suggestions?: { id: string; label: string; action: string; prompt?: string | null }[]
  turns?: {
    turn: number
    prompt: string
    /** Names of what that message carried (videos, pictures); shown on the message after a reload. */
    attachments?: string[]
    kind?: string
    reply?: string | null
    state: string
    durationSec?: number | null
    suggestions?: { id: string; label: string; action: string; prompt?: string | null }[]
    /** The steps that turn showed while it ran (backend2 keeps them per turn). */
    activity?: ChatJobWire['activity']
    /** Why that turn failed. */
    error?: string | null
    /** The person's rating of that turn. */
    feedback?: { rating: 'up' | 'down'; reason?: string; tags?: string[] } | null
    /** Earlier words of that message, when it was changed. */
    edits?: { prompt: string; at?: string }[]
  }[]
  activity?: {
    id: string
    kind: string
    title: string
    detail?: string | null
    state: string
    at: string
    endedAt?: string | null
  }[]
  createdAt?: string
  updatedAt?: string
  /** What the edit saw before editing, and the frame sheets (backend2). */
  analysis?: {
    seen?: { people_max?: number; main_item?: string; items?: { name?: string }[]; text?: string[]; places?: string[] } | null
    beforeSheet?: string | null
    plannedSheet?: string | null
    afterSheet?: string | null
    review?: {
      summary?: string | null
      problems?: { scene?: string; problems?: string[]; note?: string }[]
      directorReview?: Partial<NonNullable<ChatAnalysis['captionReview']>>
    } | null
  } | null
  /** Templates on offer right now (backend2). */
  lookChoice?: {
    open?: boolean
    secondsLeft?: number
    seconds?: number
    options?: { id?: string; label?: string; desc?: string; best?: boolean; imageUrl?: string }[]
  } | null
  /** The final frames before the render (backend2): continue, or type a change. */
  framesReview?: {
    open?: boolean
    secondsLeft?: number
    seconds?: number
    round?: number
    /** The video is already being made while the frames are shown (backend2 B2_FRAMES_REVIEW_EARLY_RENDER): no countdown. */
    rendering?: boolean
    frames?: { n?: number; t?: number; template?: string; imageUrl?: string }[]
    /** The live preview page for the plan on screen (backend2 renderer/player); absent until its files are ready. */
    player?: { url?: string; version?: string; bytes?: number } | null
  } | null
  /** The question the backend waits on (any state); null = none. */
  question?: {
    id?: string
    kind?: string
    text?: string
    options?: { id?: string; label?: string; hint?: string | null; recommended?: boolean; imageUrl?: string | null }[]
    multi?: boolean
    allowText?: boolean
    allowUpload?: boolean
    allowLink?: boolean
  } | null
  /** Stream clipping (kind `clips`): the clips, best first, and the footage they came from. */
  clips?: unknown[]
  source?: unknown
}

const ms = (iso: string | undefined | null): number | null => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

/** Wire activity -> events; a malformed or unknown-kind entry is dropped, never an error. */
export function toActivity(raw: ChatJobWire['activity']): ActivityEvent[] {
  const out: ActivityEvent[] = []
  for (const e of raw ?? []) {
    const at = ms(e?.at)
    const kind = e?.kind
    const state = e?.state
    if (at === null || typeof e.id !== 'string' || typeof e.title !== 'string') continue
    if (kind !== 'thought' && kind !== 'say' && kind !== 'tool') continue
    if (state !== 'running' && state !== 'done' && state !== 'failed') continue
    out.push({ id: e.id, kind, title: e.title, detail: e.detail ?? null, state, at, endedAt: ms(e.endedAt) })
  }
  return out
}

/** Wire analysis -> the typed one; anything malformed becomes null / empty, never an error. */
export function toAnalysis(raw: ChatJobWire['analysis']): ChatAnalysis | null {
  if (!raw) return null
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const s = raw.seen
  const review = raw.review?.directorReview
  const c = review?.captions
  const score = (n?: number | null) => typeof n === 'number' && n >= 0 && n <= 100 ? n : null
  const valid = (item: { at: number; word: string }) => Number.isFinite(item?.at) && item.at >= 0 && !!str(item.word)
  let captionReview: ChatAnalysis['captionReview']
  if (c && Number.isInteger(c.words) && c.words > 0 && Number.isInteger(c.checked) && c.checked >= 0 && c.checked <= c.words
      && Array.isArray(c.flags) && Array.isArray(c.changes)) {
    captionReview = {
      score: c.checked ? score(review?.score) : null, layout_score: score(review?.layout_score),
      remaining: Array.isArray(review?.remaining)
        ? review.remaining.filter(x => Number.isFinite(x?.at) && x.at >= 0 && str(x.note)) : [],
      captions: {
        checked: c.checked, words: c.words,
        flags: c.flags.filter(x => valid(x) && (x.reason === 'name' || x.reason === 'audio')),
        changes: c.changes.filter(x => valid(x) && str(x.to)),
      },
    }
  }
  return {
    ...(captionReview && { captionReview }),
    seen: s
      ? {
          peopleMax: typeof s.people_max === 'number' ? s.people_max : 0,
          mainItem: str(s.main_item) ?? '',
          items: (s.items ?? []).map((i) => str(i?.name)).filter((x): x is string => !!x),
          text: (s.text ?? []).filter((x): x is string => typeof x === 'string' && !!x),
          places: (s.places ?? []).filter((x): x is string => typeof x === 'string' && !!x),
        }
      : null,
    beforeSheet: str(raw.beforeSheet),
    plannedSheet: str(raw.plannedSheet),
    afterSheet: str(raw.afterSheet),
    review: raw.review
      ? {
          summary: str(raw.review.summary),
          problems: (raw.review.problems ?? [])
            .filter((p) => typeof p?.scene === 'string')
            .map((p) => ({ scene: p.scene!, problems: (p.problems ?? []).filter((x) => typeof x === 'string'), note: p.note ?? '' })),
        }
      : null,
  }
}

/** Wire template choice -> the typed one; malformed options are dropped. No options is still a choice: the link / upload box. */
export function toLookChoice(raw: ChatJobWire['lookChoice'], receivedAt = Date.now()): LookChoice | null {
  if (!raw || raw.open !== true) return null
  const options = (raw.options ?? [])
    .filter((o) => typeof o.id === 'string' && typeof o.label === 'string' && typeof o.imageUrl === 'string')
    .map((o) => ({ id: o.id!, label: o.label!, desc: o.desc ?? '', best: o.best === true, imageUrl: o.imageUrl! }))
  const secondsLeft = typeof raw.secondsLeft === 'number' ? Math.max(0, raw.secondsLeft) : 0
  return { open: true, secondsLeft, seconds: typeof raw.seconds === 'number' ? raw.seconds : secondsLeft, receivedAt, options }
}

/** Wire final frames -> the typed ones; frames without a picture are dropped, and no frames means nothing to show. */
export function toFramesReview(raw: ChatJobWire['framesReview'], receivedAt = Date.now()): FramesReview | null {
  if (!raw || raw.open !== true) return null
  const frames = (raw.frames ?? [])
    .filter((f) => typeof f.imageUrl === 'string' && typeof f.n === 'number')
    .map((f) => ({ n: f.n!, t: typeof f.t === 'number' ? f.t : 0, template: f.template ?? '', imageUrl: f.imageUrl! }))
  if (frames.length === 0) return null
  const secondsLeft = typeof raw.secondsLeft === 'number' ? Math.max(0, raw.secondsLeft) : 0
  return {
    open: true, secondsLeft, seconds: typeof raw.seconds === 'number' ? raw.seconds : secondsLeft, receivedAt,
    round: typeof raw.round === 'number' ? raw.round : 1, frames, player: toLivePlayer(raw.player), rendering: raw.rendering === true,
  }
}

const QUESTION_KINDS = ['intent', 'look', 'clarify', 'clips_settings', 'elements'] as const

/** Wire question -> the typed one. Malformed options are dropped; no id / text means no question. */
export function toQuestion(raw: ChatJobWire['question']): ChatQuestion | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id || typeof raw.text !== 'string') return null
  const kind = (QUESTION_KINDS as readonly string[]).includes(raw.kind ?? '') ? (raw.kind as ChatQuestion['kind']) : 'clarify'
  return {
    id: raw.id,
    kind,
    text: raw.text,
    options: (raw.options ?? [])
      .filter((o) => typeof o?.id === 'string' && o.id && typeof o.label === 'string')
      .map((o) => ({
        id: o.id!, label: o.label!, hint: o.hint || null, recommended: o.recommended === true, imageUrl: o.imageUrl || null,
      })),
    multi: raw.multi === true,
    allowText: raw.allowText === true,
    allowUpload: raw.allowUpload === true,
    allowLink: raw.allowLink === true,
  }
}

/** Wire live preview -> typed; only an http(s) page is accepted (it is put in an iframe). */
export function toLivePlayer(raw: NonNullable<ChatJobWire['framesReview']>['player']): LivePlayer | null {
  if (!raw || typeof raw.url !== 'string' || !/^https?:\/\//i.test(raw.url)) return null
  return { url: raw.url, version: String(raw.version ?? raw.url), bytes: typeof raw.bytes === 'number' && raw.bytes > 0 ? raw.bytes : 0 }
}

const TERMINAL: Record<string, ChatJobStatus> = { complete: 'complete', failed: 'failed', cancelled: 'cancelled' }

/** Wire -> snapshot. `state` is also the stage key (analyzing | planning | assembling | rendering). */
const ACTIONS = ['upload', 'library', 'send'] as const

/** Quick replies from the wire: unknown actions are dropped, never shown as dead buttons. */
export function toSuggestions(raw: { id: string; label: string; action: string; prompt?: string | null }[] | undefined): ChatSuggestion[] {
  return (raw ?? [])
    .filter((s) => (ACTIONS as readonly string[]).includes(s.action) && s.label)
    .map((s) => ({ id: s.id, label: s.label, action: s.action as ChatSuggestion['action'], prompt: s.prompt ?? null }))
}

export function toSnapshot(w: ChatJobWire): ChatJobSnapshot {
  const state = w.state ?? 'queued'
  const status: ChatJobStatus = TERMINAL[state] ?? (state === 'queued' ? 'queued' : 'running')
  const videoUrl = w.previewUrl ?? w.downloadUrl ?? null
  return {
    jobId: w.id,
    status,
    stage: status === 'running' || status === 'queued' ? state : null,
    progress: typeof w.progress === 'number' ? w.progress : null,
    message: w.message ?? null,
    result:
      status === 'complete' && videoUrl
        ? {
            videoUrl, downloadUrl: w.downloadUrl ?? null, fileName: w.downloadFilename ?? null, styleReuse: w.styleReuse, videoReadyAt: w.videoReadyAt,
            ...(w.changePreview?.kind === 'music' && w.changePreview.originalUrl
              ? { musicPreview: { originalUrl: w.changePreview.originalUrl, baseTurn: w.changePreview.baseTurn } }
              : {}),
          }
        : null,
    error: w.error ?? null,
    turn: w.turn ?? 1,
    reply: w.reply ?? null,
    videoIds: w.videoIds ?? [],
    canFollowUp: w.canFollowUp ?? false,
    ...(w.reel ? { reel: true } : {}),
    remote: w.remote ?? null,
    kind: w.kind,
    suggestions: toSuggestions(w.suggestions),
    projectId: w.projectId ?? null,
    stageTimings: (w.stageTimings ?? [])
      .map((e) => ({ state: e.state, stage: e.stage ?? null, at: ms(e.at) }))
      .filter((e): e is StageEvent => e.at !== null),
    startedAt: ms(w.stageTimings?.[0]?.at) ?? ((w.turn ?? 1) === 1 ? ms(w.createdAt) : null),
    updatedAt: ms(w.updatedAt),
    durationSec: w.turns?.find((t) => t.turn === (w.turn ?? 1))?.durationSec ?? null,
    activity: toActivity(w.activity),
    analysis: toAnalysis(w.analysis),
    lookChoice: status === 'running' ? toLookChoice(w.lookChoice) : null,
    ...(w.kind === 'clips' ? { clips: toClips(w.clips), source: toClipsSource(w.source) } : {}),
    placementOpen: w.placementOpen ?? false,
    placementQuestion: w.placementQuestion ?? null,
    framesReview: status === 'running' ? toFramesReview(w.framesReview) : null,
    question: toQuestion(w.question),
  }
}

const jobPath = (id: string) => `/chat/jobs/${encodeURIComponent(id)}`

// Retain a key after ambiguous transport failures so retrying the same send does not start another job.
const pendingMutations = new Map<string, { key: string; at: number }>()

async function postChatMutation(path: string, body: object, signal?: AbortSignal): Promise<ChatJobWire> {
  const fingerprint = JSON.stringify([mutationAuth.getState().user?.id, path, body])
  const existing = pendingMutations.get(fingerprint)
  const now = Date.now()
  if (existing && now - existing.at >= 15 * 60_000) pendingMutations.delete(fingerprint)
  if (!pendingMutations.has(fingerprint)) {
    if (pendingMutations.size >= 32) pendingMutations.delete(pendingMutations.keys().next().value!)
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    pendingMutations.set(fingerprint, { key, at: now })
  }
  try {
    const result = await apiClient.post(path, body, { signal, headers: { 'Idempotency-Key': pendingMutations.get(fingerprint)!.key } })
    pendingMutations.delete(fingerprint)
    return result as ChatJobWire
  } catch (error) {
    const inProgress = error instanceof ApiError && Array.isArray(error.details)
      && error.details.some((detail) => detail?.type === 'idempotency_in_progress')
    if (error instanceof ApiError && error.status < 500 && !inProgress) pendingMutations.delete(fingerprint)
    throw error
  }
}

export const httpChatApi: ChatApi = {
  async createJob(input, signal) {
    return toSnapshot(
      (await postChatMutation(
        '/chat/jobs',
        {
          projectId: input.projectId, videoIds: input.videoIds, prompt: input.prompt,
          ...(input.overlayIds?.length ? { overlayIds: input.overlayIds } : {}),
          ...(input.kind === 'reel' ? { kind: 'reel', mediaIds: input.mediaIds ?? [], ...(input.auto ? { auto: true } : {}) } : {}),
          ...(input.chatId ? { chatId: input.chatId } : {}),
          ...(input.reuseStyle ? { reuseStyle: input.reuseStyle } : {}),
        },
        signal,
      )) as ChatJobWire,
    )
  },
  async followUp(jobId, prompt, signal, videoIds, overlayIds) {
    const body = {
      prompt,
      ...(videoIds && videoIds.length > 0 ? { videoIds } : {}),
      ...(overlayIds && overlayIds.length > 0 ? { overlayIds } : {}),
    }
    return toSnapshot((await postChatMutation(`${jobPath(jobId)}/followup`, body, signal)) as ChatJobWire)
  },
  async getJob(jobId, signal) {
    return toSnapshot((await apiClient.get(jobPath(jobId), { signal })) as ChatJobWire)
  },
  async editTurn(jobId, turn, prompt) {
    return toSnapshot((await apiClient.post(`${jobPath(jobId)}/edit`, { prompt, turn })) as ChatJobWire)
  },
  async retryTurn(jobId) {
    return toSnapshot((await postChatMutation(`${jobPath(jobId)}/retry`, {})) as ChatJobWire)
  },
  async interrupt(jobId, prompt) {
    return toSnapshot((await apiClient.post(`${jobPath(jobId)}/interrupt`, { prompt })) as ChatJobWire)
  },
  async cancelJob(jobId) {
    return toSnapshot((await apiClient.post(`${jobPath(jobId)}/cancel`)) as ChatJobWire)
  },
  async answerLook(jobId, answer) {
    await apiClient.post(`${jobPath(jobId)}/look`, answer)
  },
  async answerFrames(jobId, answer) {
    await apiClient.post(`${jobPath(jobId)}/frames`, answer)
  },
  async answer(jobId, body) {
    return toSnapshot((await apiClient.post(`${jobPath(jobId)}/answer`, body)) as ChatJobWire)
  },
}

export interface LibraryVideo {
  id: string
  name: string
  durationSec: number
  projectId: string
  createdAt: string
}

/** The person's library: every video they uploaded, newest first. */
export async function fetchLibrary(signal?: AbortSignal): Promise<{ items: LibraryVideo[]; total: number }> {
  const raw = (await apiClient.get('/chat/library?limit=50', { signal })) as { items?: LibraryVideo[]; total?: number }
  return { items: raw.items ?? [], total: raw.total ?? 0 }
}

let current: ChatApi | null = null

export function getChatApi(): ChatApi {
  return (current ??= httpChatApi)
}

export function setChatApi(api: ChatApi | null): void {
  current = api
}

/** A link anyone can open to watch a finished video, or one clip of a clipping chat (30 days). */
export async function shareChat(jobId: string, clipId?: string, turn?: number): Promise<{ url: string; expiresAt: number }> {
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined
  const raw = (await apiClient.post(`${jobPath(jobId)}/share`, { ...(clipId ? { clipId } : {}), ...(turn ? { turn } : {}), ...(origin ? { origin } : {}) })) as {
    url?: string
    expiresAt?: number
  }
  if (!raw.url) throw new Error('no link')
  return { url: raw.url, expiresAt: raw.expiresAt ?? 0 }
}

/** What a share link plays (public: no sign-in). */
export interface SharedVideo {
  kind: 'video' | 'clip'
  title: string
  videoUrl: string
  downloadUrl: string
  fileName: string | null
}

export async function fetchShared(token: string, signal?: AbortSignal): Promise<SharedVideo | null> {
  try {
    return (await apiClient.get(`/share/chat/${encodeURIComponent(token)}`, { signal })) as SharedVideo
  } catch {
    return null
  }
}

/** Thumbs up / down on a finished turn; `rating: null` takes it back. Kept apart from ChatApi like the other small calls. */
export async function sendFeedback(
  jobId: string, turn: number, rating: 'up' | 'down' | null, reason = '', tags: string[] = [],
): Promise<void> {
  await apiClient.post(`${jobPath(jobId)}/feedback`, { turn, rating, reason, tags })
}

/** Should this person get the one-time star question now? The server knows (a finished edit, never asked before). */
export async function getStarsDue(): Promise<boolean> {
  return ((await apiClient.get('/chat/stars')) as { ask?: boolean }).ask === true
}

/** Their answer, 1 to 5, with what they did not like; `null` = closed without one (they are not asked again either way). */
export async function sendStars(stars: number | null, reasons: string[] = []): Promise<void> {
  await apiClient.post('/chat/stars', { stars, reasons })
}

/** Is "Try with a sample video" on offer for this person? (No chats yet, never used it, and there is an approved sample.) */
export async function getSampleOffer(signal?: AbortSignal): Promise<boolean> {
  return ((await apiClient.get('/chat/sample', { signal })) as { available?: boolean }).available === true
}

/** Start the edit of the sample video; resolves with its chat's id. 409 `sample_used` = they had theirs (`details.jobId`). */
export async function startSampleJob(projectId: string, language: string): Promise<string> {
  return ((await apiClient.post('/chat/sample', { projectId, language })) as ChatJobWire).id
}

/** The person pressed Download on a finished turn (a quiet signal; a failure never matters). */
export function sendDownloaded(jobId: string, turn: number): void {
  logEditActivity('edit.download_clicked', { jobId, turn })
  void apiClient.post(`${jobPath(jobId)}/downloaded`, { turn }).catch(() => undefined)
}

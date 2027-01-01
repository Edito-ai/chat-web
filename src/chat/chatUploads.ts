import { apiClient, ApiError } from '@/lib/apiClient'
import { uploadParts, type DoneParts } from '@/lib/uploadParts'
import type { VideoProbe } from './probe'
import type { ProjectShape } from './projectShape'

/**
 * The chat's own upload store on the backend. A video sent in a chat is not an item of a project's media library, so these
 * routes live apart from the editor's (`/projects`, `/uploads`), which belong to that library.
 */
const STORE = '/chat/store'

/**
 * The chat's upload path to the backend, trimmed from the editor's: create a project, upload each video into it
 * (one request for small files, chunked straight-to-R2 for big ones), and the asset id that comes back IS the
 * `videoId` for POST /chat/jobs. No thumbnails, peaks or checksums: the chat never shows a library.
 */

/** Below this a single multipart POST beats chunked upload's extra round trips. */
const CHUNKED_UPLOAD_THRESHOLD = 8 * 1024 * 1024
/** Matches the backend's default chunk size and clears R2's 5 MB floor for non-final parts. */
const CHUNK_SIZE = 8 * 1024 * 1024
const MAX_ATTEMPTS = 3
const RETRY_BASE_MS = 1000

export async function createChatProject(shape: ProjectShape): Promise<string> {
  const project = await apiClient.post(`${STORE}/projects`, {
    name: `Chat edit ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    location: 'Chat',
    width: shape.width,
    height: shape.height,
    resLabel: shape.resLabel,
    fps: shape.fps,
    aspect: shape.aspect,
    contentType: 'talking_head',
  })
  return project.id as string
}

/** Best effort: removes an uploaded asset the user took out of the message. */
export async function deleteAsset(assetId: string): Promise<void> {
  await apiClient.delete(`${STORE}/media/${encodeURIComponent(assetId)}`).catch(() => undefined)
}

export interface UploadOptions {
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
}

interface UploadSession {
  uploadId: string
  chunkSize: number
  totalChunks: number
  /** Parts that already arrived: a retry sends only the others. */
  done: DoneParts
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Uploads one video into the project and returns the backend asset id. Retries; a chunked retry resumes. */
export async function uploadVideo(projectId: string, file: File, probe: VideoProbe, opts: UploadOptions = {}): Promise<string> {
  let session: UploadSession | undefined
  let chunked = file.size > CHUNKED_UPLOAD_THRESHOLD
  let lastError: unknown
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return chunked
        ? await uploadChunked(projectId, file, probe, opts, session, (s) => (session = s))
        : await uploadSingle(projectId, file, probe, opts)
    } catch (e) {
      lastError = e
      if (opts.signal?.aborted) break
      if (e instanceof ApiError && e.code === 'use_resumable_upload' && !chunked) {
        chunked = true
      } else if (e instanceof ApiError && e.status === 404 && session) {
        session = undefined
      } else if (e instanceof ApiError && e.status < 500 && e.status !== 408 && e.status !== 429) {
        break
      }
      if (attempt < MAX_ATTEMPTS) await sleep(RETRY_BASE_MS * 2 ** (attempt - 1))
    }
  }
  // Retries exhausted (or cancelled): release the R2 session so it does not sit billing until the 24h sweep.
  if (session) void apiClient.delete(`${STORE}/uploads/${session.uploadId}`).catch(() => undefined)
  throw lastError
}

/** Uploads one picture (a logo, a photo) into the project and returns the backend asset id (`kind: image`). */
export async function uploadPicture(projectId: string, file: File, opts: UploadOptions = {}): Promise<string> {
  const form = new FormData()
  form.set('name', file.name)
  form.set('kind', 'image')
  form.set('duration', '0')
  form.set('file', file, file.name)
  const body = await apiClient.upload(`${STORE}/projects/${encodeURIComponent(projectId)}/media`, form, { signal: opts.signal })
  opts.onProgress?.(1)
  return body.id as string
}

/** Fields shared by both upload routes. `hasAudio` unknown is sent as true; the server ffprobes the real file. */
function metaFields(file: File, probe: VideoProbe) {
  return {
    name: file.name,
    kind: 'video' as const,
    duration: probe.duration,
    width: probe.width ?? undefined,
    height: probe.height ?? undefined,
    hasAudio: probe.hasAudio ?? true,
  }
}

async function uploadSingle(projectId: string, file: File, probe: VideoProbe, opts: UploadOptions): Promise<string> {
  const m = metaFields(file, probe)
  const form = new FormData()
  form.set('name', m.name)
  form.set('kind', m.kind)
  form.set('duration', String(m.duration))
  if (m.width !== undefined) form.set('width', String(m.width))
  if (m.height !== undefined) form.set('height', String(m.height))
  form.set('hasAudio', String(m.hasAudio))
  form.set('file', file, file.name)
  const body = await apiClient.upload(`${STORE}/projects/${encodeURIComponent(projectId)}/media`, form, { signal: opts.signal })
  opts.onProgress?.(1)
  return body.id as string
}

async function uploadChunked(
  projectId: string,
  file: File,
  probe: VideoProbe,
  opts: UploadOptions,
  resume: UploadSession | undefined,
  onSession: (s: UploadSession) => void,
): Promise<string> {
  const { signal, onProgress } = opts
  const session: UploadSession =
    resume ??
    (await apiClient
      .post(
        `${STORE}/projects/${encodeURIComponent(projectId)}/uploads`,
        {
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          totalSize: file.size,
          ...metaFields(file, probe),
          chunkSize: CHUNK_SIZE,
        },
        { signal },
      )
      .then((init: Omit<UploadSession, 'done'>) => ({
        uploadId: init.uploadId,
        chunkSize: init.chunkSize,
        totalChunks: init.totalChunks,
        done: new Map(),
      })))
  onSession(session)
  const { uploadId, totalChunks, chunkSize, done } = session

  const parts = await uploadParts({
    size: file.size,
    chunkSize,
    totalChunks,
    done,
    read: (start, end) => file.slice(start, end),
    issueUrl: (index) => apiClient.get(`${STORE}/uploads/${uploadId}/parts/${index}/url`, { signal }),
    signal,
    onProgress: (uploaded) => onProgress?.(Math.min(1, uploaded / file.size)),
  })
  const created = await apiClient.post(`${STORE}/uploads/${uploadId}/complete`, { parts }, { signal })
  return created.id as string
}

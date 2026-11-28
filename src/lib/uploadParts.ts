/**
 * The part loop of a chunked upload (`chat/chatUploads.ts`): several parts travel at once, each part retries on its own,
 * and the ETag of every part that arrived is kept so a retry of the whole upload sends only what is missing.
 * Same code as the desktop app's `Frontend/src/shared/lib/uploadParts.ts`.
 */

/** Enough to fill a link one connection cannot, while leaving the browser free connections for everything else. */
export const PARALLEL_PARTS = 4
const PART_ATTEMPTS = 3
const PART_RETRY_BASE_MS = 1000

export interface CompletedPart {
  partNumber: number
  etag: string
}

/** Parts that arrived, by zero-based index. Lives on the upload session, so it survives a retry of the same upload. */
export type DoneParts = Map<number, CompletedPart>

export interface UploadPartsOptions {
  size: number
  chunkSize: number
  totalChunks: number
  /** Filled in as parts arrive; what is already in it is not sent again. */
  done: DoneParts
  read: (start: number, end: number) => Blob | Promise<Blob>
  issueUrl: (index: number) => Promise<{ url: string; partNumber: number }>
  signal?: AbortSignal
  onProgress?: (uploadedBytes: number) => void
}

/**
 * PUT one part and return its ETag. `XMLHttpRequest`, not `fetch`: only it says how much of the body has left, and with
 * several parts sharing the line the first one can take minutes to finish.
 */
function putPart(url: string, partNumber: number, body: Blob, onSent: (bytes: number) => void, signal?: AbortSignal): Promise<CompletedPart> {
  return new Promise((resolve, reject) => {
    const aborted = () => new DOMException('The upload was cancelled', 'AbortError')
    if (signal?.aborted) return reject(aborted())

    const xhr = new XMLHttpRequest()
    const cancel = () => xhr.abort()
    signal?.addEventListener('abort', cancel)
    xhr.upload.onprogress = (e) => onSent(e.loaded)
    xhr.onloadend = () => signal?.removeEventListener('abort', cancel)
    xhr.onabort = () => reject(aborted())
    // The same error `fetch` gives for a network or CORS failure, so it is explained to the person the same way.
    xhr.onerror = () => reject(new TypeError('Failed to fetch'))
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(`Chunk ${partNumber} failed: ${xhr.status} ${xhr.statusText}`))
      // The ETag is only readable if the bucket's CORS policy lists it in ExposeHeaders; without it completion is
      // impossible, so this fails loudly rather than completing an upload with a blank ETag.
      const etag = xhr.getResponseHeader('ETag')
      if (!etag) {
        return reject(new Error('R2 did not expose an ETag for this chunk. The bucket CORS policy needs ExposeHeaders: ["ETag"] for this origin.'))
      }
      resolve({ partNumber, etag: etag.replaceAll('"', '') })
    }
    xhr.open('PUT', url)
    xhr.send(body)
  })
}

/** A 4xx other than auth / timeout / rate limit is the server refusing: asking again gets the same answer. */
function isRefusal(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status
  return typeof status === 'number' && status >= 400 && status < 500 && ![401, 408, 429].includes(status)
}

/** Resolves early on abort, so cancelling never waits out a backoff. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish)
  })
}

/** Sends every part not yet in `done` and returns all of them in part order. */
export async function uploadParts(opts: UploadPartsOptions): Promise<CompletedPart[]> {
  const { size, chunkSize, totalChunks, done, read, issueUrl, signal, onProgress } = opts
  const sizeOf = (index: number) => Math.max(0, Math.min(chunkSize, size - index * chunkSize))

  const pending: number[] = []
  let uploaded = 0
  for (let index = 0; index < totalChunks; index++) {
    if (done.has(index)) uploaded += sizeOf(index)
    else pending.push(index)
  }

  let next = 0
  let failure: { error: unknown } | undefined

  /** Bytes already out for each part still travelling. */
  const sending = new Map<number, number>()
  let reported = 0
  // Never backwards (a part that is sent again starts from zero), and in steps of at least half a percent so the screen
  // is not redrawn for every packet.
  const report = () => {
    let total = uploaded
    for (const bytes of sending.values()) total += bytes
    total = Math.min(total, size)
    if (total <= reported || (total < size && total - reported < size / 200)) return
    reported = total
    onProgress?.(total)
  }

  const send = async (index: number) => {
    const start = index * chunkSize
    const body = await read(start, start + sizeOf(index))
    for (let attempt = 1; ; attempt++) {
      try {
        // A fresh URL on every attempt: an expired one is among the reasons a part fails.
        const issued = await issueUrl(index)
        const onSent = (bytes: number) => {
          sending.set(index, Math.min(bytes, body.size))
          report()
        }
        done.set(index, await putPart(issued.url, issued.partNumber, body, onSent, signal))
        return
      } catch (e) {
        sending.delete(index)
        if (signal?.aborted || failure || attempt >= PART_ATTEMPTS || isRefusal(e)) throw e
        await pause(PART_RETRY_BASE_MS * 2 ** (attempt - 1), signal)
        if (signal?.aborted || failure) throw e
      }
    }
  }

  // A worker never rejects: parts already on their way are allowed to finish (and be remembered) before this
  // function throws, so the next attempt never overlaps this one.
  const worker = async () => {
    while (!failure && next < pending.length) {
      const index = pending[next++]!
      try {
        signal?.throwIfAborted()
        await send(index)
        sending.delete(index)
        uploaded += sizeOf(index)
        report()
      } catch (error) {
        failure ??= { error }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, pending.length) }, worker))
  if (failure) throw failure.error

  return [...done.values()].sort((a, b) => a.partNumber - b.partNumber)
}

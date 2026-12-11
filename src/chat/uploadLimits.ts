/**
 * How much footage the web chat takes in one message, checked before anything is uploaded so nobody waits for a big upload
 * only to be refused. Anything bigger belongs in the desktop software.
 * The count is also enforced by the server (backend2 `b2/chat/jobs/footage.py`; the software goes through it too, so the
 * server's size limit is higher): change the count in both.
 */
import { isWindowsComputer } from './software'

export const MAX_JOIN_VIDEOS = 10
export const MAX_WEB_BYTES = 500 * 1024 ** 2

/** Too big for the web chat: the screen offers the software with this one. */
export class SoftwareNeededError extends Error {}

export const tooBigText = (windows: boolean = isWindowsComputer()): string =>
  windows
    ? 'Videos over 500 MB need the Broll AI software. Download it, or choose smaller videos.'
    : 'Videos over 500 MB need the Broll AI software, which is for Windows. Use a Windows PC, or choose smaller videos.'

/**
 * Why these new videos cannot join the ones already attached, as an error with a sentence for the person; null when they can.
 * `have` = the attached videos (`size` unknown for a library video, which is already uploaded). `added` = the new files' sizes.
 */
export function uploadLimitProblem(have: { size?: number }[], added: number[]): Error | null {
  if (have.length + added.length > MAX_JOIN_VIDEOS) {
    const room = Math.max(0, MAX_JOIN_VIDEOS - have.length)
    const next = have.length === 0 ? `Choose ${MAX_JOIN_VIDEOS} or fewer.` : room ? `You can add ${room} more.` : 'Remove one to add another.'
    return new Error(`One edit can take up to ${MAX_JOIN_VIDEOS} videos. ${next}`)
  }
  if (added.every((n) => n === 0)) return null
  const total = have.reduce((sum, a) => sum + (a.size ?? 0), 0) + added.reduce((sum, n) => sum + n, 0)
  return total > MAX_WEB_BYTES ? new SoftwareNeededError(tooBigText()) : null
}

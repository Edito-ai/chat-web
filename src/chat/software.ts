/** The desktop software: where to get it, and which machines can run it. */
import { MARKETING_URL } from '@/lib/env'

export const SOFTWARE_URL = `${MARKETING_URL}/download`

export function isWindowsComputer(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Windows NT/i.test(ua)
}

/** A Windows PC or a Mac (the download page picks the right file). An iPad calls itself a Mac, but has a touch screen. */
export function isDesktopComputer(
  ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  touchPoints: number = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints,
): boolean {
  return isWindowsComputer(ua) || (/Macintosh/i.test(ua) && touchPoints <= 1)
}

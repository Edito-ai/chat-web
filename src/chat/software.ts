/** The desktop software: where to get it, and whether this computer can run it (Windows only for now; Mac is coming soon). */
import { MARKETING_URL } from '@/lib/env'

export const SOFTWARE_URL = `${MARKETING_URL}/download`

export function isWindowsComputer(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /Windows NT/i.test(ua)
}

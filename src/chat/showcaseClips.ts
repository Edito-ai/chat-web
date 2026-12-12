import { API_BASE } from '@/lib/env'

/**
 * The five clips in the home screen's fan, the same ones the desktop app shows. The backend serves them
 * (`GET /public/showcase/<name>`, one year immutable cache). The name carries a short content hash: a changed clip gets a
 * new name, never a stale cache. Order = left to right.
 */
const NAMES = ['1-28bed4b3.mp4', '2-faff562e.mp4', '3-83485eb2.mp4', '4-0949f102.mp4', '5-a979b0f3.mp4'] as const

export const SHOWCASE: readonly string[] = NAMES.map((n) => `${API_BASE}/public/showcase/${n}`)

import { create } from 'zustand'
import type { HelpTab } from './accountStore'
import type { MeetingTopic } from './lib/supportTickets'

/** What the Help dialog starts with when something else (the "stuck" nudge) opens it. */
export interface HelpPrefill {
  subject?: string
  message?: string
  /** Stored on the ticket next to the browser details (job id, stage ...), so support can find the run. */
  context?: Record<string, unknown>
}

/** The three short forms of the sidebar's Help menu. */
export type SupportFlow = 'meeting' | 'bug' | 'feature'

interface HelpState {
  /** Where the sidebar's Help popover is open (viewport point), or null. */
  menu: { x: number; y: number } | null
  flow: SupportFlow | null
  /** The topic the meeting form starts on ("Talk to sales" picks Enterprise). */
  topic: MeetingTopic | null
  openMenu: (at: { x: number; y: number }) => void
  closeMenu: () => void
  openFlow: (flow: SupportFlow, topic?: MeetingTopic) => void
  closeFlow: () => void
  open: { tab: HelpTab; prefill?: HelpPrefill } | null
  show: (tab: HelpTab, prefill?: HelpPrefill) => void
  hide: () => void
}

/** The one Help dialog of the chat screen: the always-visible button and the stuck nudge both open it from here. */
export const useHelp = create<HelpState>()((set) => ({
  open: null,
  menu: null,
  flow: null,
  topic: null,
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  openFlow: (flow, topic) => set({ menu: null, flow, topic: topic ?? null }),
  closeFlow: () => set({ flow: null }),
  show: (tab, prefill) => set({ open: { tab, prefill } }),
  hide: () => set({ open: null }),
}))

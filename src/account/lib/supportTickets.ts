import type { CreateTicketInput } from '../types'

export const MEETING_TOPICS = ['billing', 'enterprise', 'technical', 'hi'] as const
export type MeetingTopic = (typeof MEETING_TOPICS)[number]

export interface MeetingForm {
  name: string
  email: string
  /** `datetime-local` value, wall-clock time in `timezone`. */
  preferredAt: string
  timezone: string
  topic: MeetingTopic
  /** Optional. */
  note: string
}

const TOPIC_SUBJECT: Record<MeetingTopic, string> = { billing: 'Billing', enterprise: 'Enterprise', technical: 'Technical', hi: 'Just say hi' }

/**
 * "Schedule a meeting": the same ticket the desktop app sends, so the admin Support inbox shows it as a meeting. The
 * details are also written into the message, because the email to the team carries the message and not `diagnostics`.
 */
export function buildMeetingTicket(f: MeetingForm): CreateTicketInput {
  const topic = TOPIC_SUBJECT[f.topic]
  const note = f.note.trim()
  const details = [
    `Topic: ${topic}`,
    `Preferred time: ${f.preferredAt.replace('T', ' ')} (${f.timezone})`,
    `Name: ${f.name.trim()}`,
    `Email: ${f.email.trim()}`,
  ].join('\n')
  return {
    category: f.topic === 'billing' ? 'billing' : 'feature_request',
    severity: 'normal',
    subject: `[Call] ${topic}`,
    message: `${note || `Meeting request: ${topic}.`}\n\n--- Meeting request ---\n${details}`,
    diagnostics: {
      source: 'chat-web',
      kind: 'call',
      meeting: { preferredAt: f.preferredAt, timezone: f.timezone, topic: f.topic, name: f.name.trim() || null, email: f.email.trim() || null, contact: f.email.trim() || null },
    },
  }
}

/** "Suggest a feature": one answer; its first line becomes the subject. */
export function buildFeatureTicket(message: string): CreateTicketInput {
  const text = message.trim()
  return {
    category: 'feature_request',
    severity: 'normal',
    subject: `[Idea] ${text.split('\n')[0]}`.slice(0, 200),
    message: text,
    diagnostics: { source: 'chat-web', kind: 'feature' },
  }
}

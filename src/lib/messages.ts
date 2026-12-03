import type { Message } from '../types'
import { minutesBetween } from './date'

/** Minutes from a family message to the concierge reply that answered it. */
export function responseMinutes(msg: Message): number | null {
  return msg.answeredAt ? minutesBetween(msg.sentAt, msg.answeredAt) : null
}

/** Minutes from the earliest message a reply answered to the reply itself. */
export function replyMinutes(reply: Message, all: Message[]): number | null {
  const answered = all.filter((m) => reply.replyToIds.includes(m.id))
  if (!answered.length) return null
  const first = answered.map((m) => m.sentAt).sort()[0]
  return minutesBetween(first, reply.sentAt)
}

export function threadFor(all: Message[], patientId: string): Message[] {
  return all.filter((m) => m.patientId === patientId).sort((a, b) => a.sentAt.localeCompare(b.sentAt))
}

import { useEffect, useRef } from 'react'
import { formatDuration, formatShort, formatTime } from '../../lib/date'
import { replyMinutes, responseMinutes } from '../../lib/messages'
import { dueLabelOf, taskStatusOf } from '../../lib/status'
import { TRIAGE_LABEL } from '../../lib/triage'
import { useAppStore } from '../../store/AppStore'
import type { Message, Triage } from '../../types'
import { StatusDot, Tag } from '../ui'

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const stamp = (at: string) => `${formatShort(at.slice(0, 10))} · ${formatTime(at.slice(11))}`
export const TRIAGE_TONE: Record<Triage, 'bad' | 'navy' | 'gray'> = { urgent: 'bad', routine: 'navy', unsorted: 'gray' }

/**
 * iMessage-style thread, from the viewer's side: your own messages in blue on the right, the other side's in grey
 * on the left. "phone" is the family's screen (family on the right); "workspace" is the concierge's (concierge on
 * the right), with triage tags and reply deadlines.
 */
export function Thread({ messages, variant }: { messages: Message[]; variant: 'phone' | 'workspace' }) {
  const { state } = useAppStore()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [messages.length])

  return (
    <div className="flex flex-col gap-1">
      {messages.map((m, i) => {
        const fromFamily = m.direction === 'from_family'
        const prev = messages[i - 1]
        const newTurn = !prev || prev.direction !== m.direction || prev.sentAt.slice(0, 10) !== m.sentAt.slice(0, 10)
        const task = fromFamily ? state.tasks.find((t) => t.relatedId === m.id) : undefined
        const waited = responseMinutes(m)
        const took = !fromFamily ? replyMinutes(m, state.messages) : null
        const mine = variant === 'phone' ? fromFamily : !fromFamily

        return (
          <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${newTurn && i > 0 ? 'mt-3' : ''}`}>
            {newTurn && (
              <p className={`mb-1 px-1 text-[12px] text-subtle ${variant === 'phone' ? 'self-center' : ''}`}>
                {variant === 'workspace' && <span className="font-medium text-muted">{m.author} · </span>}{stamp(m.sentAt)}
              </p>
            )}
            <p className={`max-w-[78%] rounded-[18px] px-3.5 py-2 text-sm leading-snug ${mine ? 'bg-accent text-white' : 'bg-[#E9E9EB] text-ink'}`}>
              {m.body}
            </p>

            {fromFamily && variant === 'workspace' && m.triage && (
              <div className="mt-1 flex flex-wrap items-center gap-2 px-1">
                <Tag tone={TRIAGE_TONE[m.triage]}>{TRIAGE_LABEL[m.triage]}{m.keywords.length ? ` · ${m.keywords.join(', ')}` : ''}</Tag>
                {waited !== null
                  ? <span className="text-[12px] text-muted">Answered in {formatDuration(waited)}</span>
                  : task && !task.completedDate
                    ? <span className={`inline-flex items-center gap-1.5 text-[12px] ${taskStatusOf(task, state.today) === 'overdue' ? 'text-bad' : 'text-muted'}`}>
                        <StatusDot status={taskStatusOf(task, state.today)} />Reply {lowerFirst(dueLabelOf(task, state.today))}
                      </span>
                    : <span className="text-[12px] text-muted">Waiting for a reply</span>}
              </div>
            )}

            {fromFamily && variant === 'phone' && waited === null && (
              <p className="mt-1 px-1 text-[12px] text-subtle">
                {m.triage === 'urgent' ? `Marked urgent · ${(state.patients.find((p) => p.id === m.patientId)?.conciergeName ?? 'The concierge').split(' ')[0]} will reply within 24 hours` : 'Delivered'}
              </p>
            )}

            {took !== null && <p className="mt-1 px-1 text-[12px] text-subtle">Replied in {formatDuration(took)}</p>}
          </div>
        )
      })}
      {!messages.length && <p className="py-6 text-center text-sm text-subtle">No messages yet.</p>}
      <div ref={end} />
    </div>
  )
}

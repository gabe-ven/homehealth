import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { formatDuration, formatShort, formatTime } from '../../lib/date'
import { responseMinutes, threadFor } from '../../lib/messages'
import { TRIAGE_LABEL, URGENT_REPLY_HOURS } from '../../lib/triage'
import { useAppStore } from '../../store/AppStore'
import type { Patient } from '../../types'
import { Thread } from '../family/Thread'
import { Button, Tag, TH } from '../ui'

const th = TH
const td = 'border-b px-3 py-2 align-top'

export function FamilyTab({ patient }: { patient: Patient }) {
  const { state, replyToFamily } = useAppStore()
  const [draft, setDraft] = useState('')
  const thread = threadFor(state.messages, patient.id)
  const familyName = state.organizations.find((o) => o.kind === 'family' && patient.organizationIds.includes(o.id))?.name ?? 'Family'
  const waiting = thread.filter((m) => m.direction === 'from_family' && !m.answeredAt)
  const fromFamily = thread.filter((m) => m.direction === 'from_family').reverse()

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!draft.trim()) return
    replyToFamily(patient.id, draft)
    setDraft('')
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-label="Family messages" className="overflow-hidden rounded-md border">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-navy">Messages with {familyName}</h2>
            <p className="text-sm text-muted">The family texts one number. Urgent keywords add a {URGENT_REPLY_HOURS}-hour reply task to Today.</p>
          </div>
          <Link to={`/family?patient=${patient.id}`} className="text-sm text-accent hover:underline">Open Family App view</Link>
        </header>
        <div className="max-h-[30rem] overflow-y-auto bg-white px-4 py-4">
          <Thread messages={thread} variant="workspace" />
        </div>
        <form onSubmit={send} className="grid gap-2 border-t px-4 py-3">
          <label htmlFor="reply" className="text-sm font-medium">
            Reply to {familyName}
            {waiting.length > 0 && <span className="ml-2 font-normal text-muted">answers {waiting.length} waiting message{waiting.length > 1 ? 's' : ''}</span>}
          </label>
          <textarea
            id="reply" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send() }}
            placeholder="Type a reply"
            className="w-full resize-y rounded-md border border-line-strong px-2.5 py-1.5 focus:border-accent focus:outline-none"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">Ctrl or ⌘ + Enter to send. The reply time is recorded.</span>
            <Button type="submit" variant="primary" disabled={!draft.trim()}>Send reply</Button>
          </div>
        </form>
      </section>

      <section aria-label="Response times" className="overflow-hidden rounded-md border">
        <header className="border-b px-4 py-3">
          <h2 className="text-sm font-semibold text-navy">Response times</h2>
          <p className="text-sm text-muted">Every family message and how long it waited for a reply</p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-panel"><tr><th className={th}>Received</th><th className={th}>Message</th><th className={th}>Triage</th><th className={th}>Replied in</th></tr></thead>
            <tbody>
              {fromFamily.map((m) => {
                const mins = responseMinutes(m)
                return (
                  <tr key={m.id}>
                    <td className={`${td} whitespace-nowrap num text-muted`}>{formatShort(m.sentAt.slice(0, 10))}<br />{formatTime(m.sentAt.slice(11))}</td>
                    <td className={td}>{m.body}</td>
                    <td className={td}>{m.triage && <Tag tone={m.triage === 'urgent' ? 'bad' : m.triage === 'routine' ? 'navy' : 'warn'}>{TRIAGE_LABEL[m.triage]}</Tag>}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {mins !== null ? formatDuration(mins) : <span className="font-medium text-warn">Waiting</span>}
                    </td>
                  </tr>
                )
              })}
              {!fromFamily.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-muted">No family messages.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

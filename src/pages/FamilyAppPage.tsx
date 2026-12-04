import { ArrowUp, BatteryFull, ChevronLeft, Signal, Wifi } from 'lucide-react'
import { conciergeById } from '../lib/permissions'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Thread, TRIAGE_TONE } from '../components/family/Thread'
import { Card, PageHeader, StatusDot, Tag } from '../components/ui'
import { clockTime, formatDateTime, formatDuration, formatShort, formatTime } from '../lib/date'
import { responseMinutes, threadFor } from '../lib/messages'
import { dueLabelOf, taskStatusOf } from '../lib/status'
import { triageMessage, TRIAGE_LABEL } from '../lib/triage'
import { useAppStore } from '../store/AppStore'

/** Sample texts the presenter can drop into the phone. */
const SAMPLES = [
  'He fell in the bathroom but says he is okay.',
  'He seems confused and keeps asking what day it is.',
  'Can we move his therapy appointment to Friday?',
  'When is his next refill due?',
]

export function FamilyAppPage() {
  const { state, sendFamilyMessage, logView } = useAppStore()
  const [params, setParams] = useSearchParams()
  const patient = state.patients.find((p) => p.id === params.get('patient')) ?? state.patients[0]
  const family = state.organizations.find((o) => o.kind === 'family' && patient.organizationIds.includes(o.id))
  const [view, setView] = useState<'messages' | 'log'>('messages')
  const [draft, setDraft] = useState('')
  const preview = draft.trim() ? triageMessage(draft) : null
  const firstName = patient.name.split(' ')[0]

  // The family's own views are recorded too.
  useEffect(() => {
    if (family) logView(patient.id, view === 'messages' ? 'Viewed messages in the Family App' : 'Viewed who looked at the record', family.name)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient.id, view])

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!draft.trim()) return
    sendFamilyMessage(patient.id, draft)
    setDraft('')
    setView('messages')
  }

  const log = state.accessLog.filter((e) => e.patientId === patient.id).reverse() // newest first

  return (
    <>
      <PageHeader
        title="Family App"
        meta={`Left: what ${family?.name ?? 'the family'} sees on their phone. Right: what ${patient.conciergeName.split(' ')[0]} sees.`}
        actions={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">Family of</span>
            <select
              value={patient.id}
              onChange={(e) => setParams({ patient: e.target.value })}
              className="h-8 rounded-md border bg-white px-2 focus:border-accent focus:outline-none"
            >
              {state.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        }
      />

      <div className="grid items-start gap-6 sm:gap-10 lg:grid-cols-[375px_minmax(0,1fr)]">
        <div className="mx-auto w-[375px] max-w-full">
          {/* Device frame */}
          <div className="sm:rounded-[52px] sm:bg-[#111827] sm:p-3">
            {/* On a real phone, drop the device frame: the page already is the phone. */}
            <div className="relative flex h-[75dvh] min-h-[480px] flex-col overflow-hidden rounded-2xl border bg-white sm:h-[720px] sm:rounded-[40px] sm:border-0">
              <div aria-hidden className="absolute left-1/2 top-2.5 z-10 hidden h-7 w-28 -translate-x-1/2 rounded-full bg-black sm:block" />
              <div className="hidden h-12 items-end justify-between px-7 pb-1 text-[13px] font-semibold sm:flex">
                <span className="num">{formatTime(clockTime())}</span>
                <span className="flex items-center gap-1" aria-hidden><Signal size={14} /><Wifi size={14} /><BatteryFull size={18} /></span>
              </div>

              <div className="relative border-b border-black/10 bg-[#F9F9F9] px-4 pb-2.5 pt-2 text-center">
                <ChevronLeft size={22} className="absolute left-3 top-4 text-accent" aria-hidden />
                <span aria-hidden className="mx-auto grid size-10 place-items-center rounded-full bg-[#8E939E] text-sm font-semibold text-white">{patient.conciergeName.split(' ').map((w) => w[0]).join('')}</span>
                <p className="mt-1 text-[12px] font-medium">{patient.conciergeName}</p>
                <p className="text-[11px] text-subtle">{firstName}'s CareBridge concierge</p>
                <div role="tablist" className="mx-auto mt-2 inline-flex rounded-full bg-black/[0.06] p-0.5 text-[12px]">
                  {([['messages', 'Messages'], ['log', 'Who looked']] as const).map(([id, label]) => (
                    <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
                      className={`rounded-full px-3 py-1 ${view === id ? 'bg-white font-medium text-ink' : 'text-muted'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                {view === 'messages'
                  ? <Thread messages={threadFor(state.messages, patient.id)} variant="phone" />
                  : (
                    <div>
                      <p className="mb-2 px-1 text-[12px] text-subtle">Everyone who opened or changed {firstName}'s record.</p>
                      <ul className="divide-y rounded-xl bg-[#F2F2F7]">
                        {log.map((e) => (
                          <li key={e.id} className="px-3 py-2">
                            <p className="text-[13px] font-medium">{e.actor}</p>
                            <p className="text-[13px]">{e.action}</p>
                            <p className="text-[11px] text-subtle">{formatDateTime(e.at)}</p>
                          </li>
                        ))}
                        {!log.length && <li className="px-3 py-4 text-[13px] text-subtle">No one yet.</li>}
                      </ul>
                    </div>
                  )}
              </div>

              {view === 'messages' && (
                <form onSubmit={send} className="flex items-end gap-2 px-3 pb-2 pt-1.5">
                  <label htmlFor="family-text" className="sr-only">Text message</label>
                  <textarea
                    id="family-text" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                    placeholder={`Text ${patient.conciergeName.split(' ')[0]}`}
                    className="min-h-9 min-w-0 flex-1 resize-none rounded-[18px] border px-3.5 py-1.5 text-sm leading-6 focus:border-accent focus:outline-none"
                  />
                  <button type="submit" aria-label="Send" disabled={!draft.trim()}
                    className="mb-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent text-white disabled:bg-line-strong">
                    <ArrowUp size={18} strokeWidth={2.5} />
                  </button>
                </form>
              )}
              <div aria-hidden className="mx-auto mb-2 h-1 w-32 rounded-full bg-black" />
            </div>
          </div>

          {/* Sample chips */}
          <div className="mt-6">
            <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Try a message</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLES.map((t) => (
                <button key={t} type="button" onClick={() => { setDraft(t); setView('messages') }} title={t}
                  className="h-8 max-w-full truncate rounded-full border bg-white px-3 text-[13px] hover:bg-panel">
                  {t}
                </button>
              ))}
            </div>
            <p className="mt-3 min-h-5 text-[13px] text-muted" aria-live="polite">
              {preview && <>Will arrive as <Tag tone={TRIAGE_TONE[preview.triage]}>{TRIAGE_LABEL[preview.triage]}{preview.keywords.length ? ` · ${preview.keywords.join(', ')}` : ''}</Tag></>}
            </p>
          </div>
        </div>

        <Inbox />
      </div>
    </>
  )
}

/** Maria's side: every family message across her patients, newest first, with its urgency. */
function Inbox() {
  const { state } = useAppStore()
  const msgs = state.messages.filter((m) => m.direction === 'from_family').sort((a, b) => b.sentAt.localeCompare(a.sentAt))
  const waiting = msgs.filter((m) => !m.answeredAt).length

  return (
    <Card
      title={`${conciergeById(state.conciergeId).person.split(' ')[0]}'s inbox`}
      sub="What the concierge sees, live. Urgent texts also go to Today with a 24-hour deadline."
      actions={<span className="text-sm text-muted">{waiting} waiting</span>}
    >
      <ul>
        {msgs.map((m) => {
          const patient = state.patients.find((p) => p.id === m.patientId)
          const task = state.tasks.find((t) => t.relatedId === m.id && !t.completedDate)
          const waited = responseMinutes(m)
          return (
            <li key={m.id} className="border-b last:border-b-0">
              <Link to={`/patients/${m.patientId}/family`} className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 hover:bg-panel sm:grid-cols-[96px_minmax(0,1fr)_auto]">
                <span className="hidden sm:block">{m.triage && <Tag tone={TRIAGE_TONE[m.triage]}>{TRIAGE_LABEL[m.triage]}</Tag>}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm" title={m.body}><span className="font-medium">{m.author}</span> <span className="text-muted">· {patient?.name}</span></span>
                  <span className="block truncate text-[13px] text-muted" title={m.body}>{m.body}</span>
                </span>
                <span className="text-right text-[12px] whitespace-nowrap">
                  <span className="block text-subtle">{formatShort(m.sentAt.slice(0, 10))} · {formatTime(m.sentAt.slice(11))}</span>
                  {waited !== null
                    ? <span className="text-muted">Answered in {formatDuration(waited)}</span>
                    : task
                      ? <span className={`inline-flex items-center gap-1.5 ${taskStatusOf(task, state.today) === 'overdue' ? 'text-bad' : 'text-muted'}`}>
                          <StatusDot status={taskStatusOf(task, state.today)} />{dueLabelOf(task, state.today)}
                        </span>
                      : <span className="text-muted">Waiting</span>}
                </span>
              </Link>
            </li>
          )
        })}
        {!msgs.length && <li className="px-4 py-8 text-center text-sm text-muted">No family messages.</li>}
      </ul>
    </Card>
  )
}

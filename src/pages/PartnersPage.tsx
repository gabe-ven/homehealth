import { AnimatePresence, motion } from 'framer-motion'
import { conciergeById } from '../lib/permissions'
import { ArrowDown, ArrowUp, Check, Copy, Minus, Share2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../components/Toast'
import { Button, PageHeader, StatusDot } from '../components/ui'
import { formatLong } from '../lib/date'
import { partnerScores, scorecardText, type PartnerScore } from '../lib/partners'
import { useAppStore } from '../store/AppStore'

const th = 'h-10 border-b border-[#EEF1F6] px-4 text-left text-[11.5px] font-semibold uppercase tracking-[0.04em] text-d-muted whitespace-nowrap'
const td = 'h-14 border-b border-[#EEF1F6] px-4 align-middle'

export function PartnersPage() {
  const { state } = useAppStore()
  const navigate = useNavigate()
  const scores = partnerScores(state)
  const worst = scores[0] && scores[0].overdue > 0 ? scores[0].org.id : null
  const [sharing, setSharing] = useState<PartnerScore | null>(null)

  return (
    <>
      <PageHeader title="Partners" meta={<>Scorecard for every partner organization, from task data · <span className="num">{formatLong(state.today)}</span> · sorted by most overdue</>} />

      <section aria-label="Partner scorecard" className="card overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className={th}>Organization</th>
              <th className={`${th} text-right`}>Open</th>
              <th className={`${th} text-right`}>Overdue</th>
              <th className={`${th} text-right`}>Avg days to complete</th>
              <th className={th}>On-time rate</th>
              <th className={th}>Overdue vs last week</th>
              <th className={th}><span className="sr-only">Share</span></th>
            </tr>
          </thead>
          <tbody>
            {scores.map((s) => {
              const isWorst = s.org.id === worst
              return (
                <tr key={s.org.id} onClick={() => navigate(`/?org=${s.org.id}`)} title={`Show ${s.org.name}'s open tasks in Today`}
                  className={`cursor-pointer hover:bg-d-bg/70 ${isWorst ? 'bg-[#E5484D]/[0.03]' : ''}`}>
                  <td className={`${td} border-l-[3px] ${isWorst ? 'border-l-[#E5484D]' : 'border-l-transparent'}`}>
                    <p className="font-semibold text-d-navy">{s.org.name}</p>
                    <p className="text-[12px] text-d-muted">{isWorst ? 'Most overdue right now' : s.org.system}</p>
                  </td>
                  <td className={`${td} num text-right`}>{s.open}</td>
                  <td className={`${td} text-right`}>
                    <span className={`num inline-flex items-center gap-1.5 ${s.overdue ? 'font-semibold text-[#E5484D]' : 'text-d-muted'}`}>
                      {s.overdue > 0 && <StatusDot status="overdue" />}{s.overdue}
                    </span>
                  </td>
                  <td className={`${td} num text-right`}>{s.avgDays === null ? <span className="text-d-muted">—</span> : s.avgDays.toFixed(1)}</td>
                  <td className={td}>
                    {s.onTimeRate === null ? <span className="text-d-muted">No closed tasks</span> : (
                      <div className="flex items-center gap-3" title={`${s.onTime} of ${s.closed} closed tasks done by the due date`}>
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#EEF1F6]">
                          <div className="h-full rounded-full" style={{ width: `${s.onTimeRate}%`, background: s.onTimeRate >= 80 ? '#16A34A' : s.onTimeRate >= 50 ? '#F59E0B' : '#E5484D', minWidth: 4 }} />
                        </div>
                        <span className="num w-10">{s.onTimeRate}%</span>
                        <span className="num text-[12px] text-d-muted">{s.onTime}/{s.closed}</span>
                      </div>
                    )}
                  </td>
                  <td className={td}><Trend n={s.trend} /></td>
                  <td className={`${td} text-right`} onClick={(e) => e.stopPropagation()}>
                    <Button onClick={() => setSharing(s)}><Share2 size={14} aria-hidden />Share scorecard</Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <p className="mt-3 text-[12px] text-d-muted">
        Avg days = from a task being opened to being closed. On-time = closed by its due date. Trend compares overdue items now with 7 days ago. Click a row to see that partner's open tasks in Today.
      </p>

      <ShareDialog score={sharing} onClose={() => setSharing(null)} />
    </>
  )
}

function Trend({ n }: { n: number }) {
  if (n === 0) return <span className="inline-flex items-center gap-1 text-d-muted"><Minus size={14} aria-hidden />Same</span>
  const worse = n > 0
  const Icon = worse ? ArrowUp : ArrowDown
  return (
    <span className="inline-flex items-center gap-1 font-semibold" style={{ color: worse ? '#E5484D' : '#16A34A' }}
      title={worse ? 'More overdue than a week ago' : 'Less overdue than a week ago'}>
      <Icon size={14} aria-hidden />{worse ? '+' : ''}{n}
    </span>
  )
}

function ShareDialog({ score, onClose }: { score: PartnerScore | null; onClose: () => void }) {
  const { state } = useAppStore()
  const { toast } = useToast()
  const [copied, setCopied] = useState(false)
  const text = score ? scorecardText(score, formatLong(state.today), conciergeById(state.conciergeId)) : ''

  useEffect(() => {
    if (!score) return
    setCopied(false)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [score, onClose])

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { toast('Copy is blocked in this browser. Select the text instead.') }
  }

  return (
    <AnimatePresence>
      {score && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-d-navy/20 px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <motion.div role="dialog" aria-modal="true" aria-label={`Share scorecard: ${score.org.name}`}
            initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ duration: 0.18 }}
            className="card w-full max-w-lg p-6 shadow-[var(--shadow-float)]">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-d-navy">Share scorecard</h2>
                <p className="text-[13px] text-d-muted">For {score.org.name}'s office manager. Plain text, ready to paste into an email or fax cover.</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-d-muted hover:bg-d-bg"><X size={16} /></button>
            </div>
            <label htmlFor="scorecard-text" className="sr-only">Summary</label>
            <textarea id="scorecard-text" readOnly value={text} rows={6} onFocus={(e) => e.currentTarget.select()}
              className="w-full resize-none rounded-lg border border-[#E8EBF0] bg-d-bg px-3.5 py-3 text-sm leading-relaxed text-d-navy focus:outline-none" />
            <div className="mt-4 flex justify-end gap-2">
              <Button onClick={onClose}>Close</Button>
              <Button variant="primary" onClick={copy}>{copied ? <><Check size={14} />Copied</> : <><Copy size={14} />Copy</>}</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, Copy, Send, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { caseSummary, draftFor, nextStep } from '../../lib/assist'
import { useAppStore } from '../../store/AppStore'
import type { Patient } from '../../types'
import { useToast } from '../Toast'
import { useRunAction } from '../useRunAction'
import { Button, StatusDot } from '../ui'

/** Reveals text quickly, like it is being typed. Instant when reduced motion is on. */
function useTyped(text: string, cps = 220): string {
  const reduce = useReducedMotion()
  const [n, setN] = useState(reduce ? text.length : 0)
  useEffect(() => {
    if (reduce) { setN(text.length); return }
    setN(0)
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(text.length, Math.floor(((t - start) / 1000) * cps))
      setN(k)
      if (k < text.length) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [text, cps, reduce])
  return text.slice(0, n)
}

export function AssistPanel({ patient, open, onClose }: { patient: Patient; open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="scrim" className="fixed inset-0 z-40 bg-ink/10" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
          <motion.aside
            key="panel" role="dialog" aria-modal="true" aria-label="Assist (demo)"
            className="fixed inset-y-0 right-0 z-50 flex w-[440px] max-w-full flex-col border-l bg-white shadow-[var(--shadow-float)]"
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            <AssistBody patient={patient} onClose={onClose} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

function AssistBody({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const { state, replyToFamily, sendOrgMessage } = useAppStore()
  const run = useRunAction()
  const { toast } = useToast()
  const [copied, setCopied] = useState(false)

  // Snapshot when the panel opens, so the text doesn't retype on every app change.
  const [snap] = useState(() => {
    const step = nextStep(state, patient)
    return { summary: caseSummary(state, patient), step, draft: step ? draftFor(state, patient, step) : null }
  })
  const summaryText = useMemo(() => snap.summary.join('\n'), [snap])
  const typedSummary = useTyped(summaryText)
  const typedDraft = useTyped(snap.draft?.text ?? '', 320)
  const [sent, setSent] = useState(false)

  const copy = async () => {
    if (!snap.draft) return
    try {
      await navigator.clipboard.writeText(snap.draft.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast('Copy is blocked in this browser. Select the text instead.')
    }
  }

  const send = () => {
    const { draft, step } = snap
    if (!draft || !step || sent) return
    if (draft.to === 'family') {
      replyToFamily(patient.id, draft.text)
      toast(`Reply sent to ${draft.recipient}. Reply time recorded.`)
    } else {
      sendOrgMessage(patient.id, draft.organizationId, draft.text)
      // Sending an escalation note or a complete referral also performs that action.
      if (step.action.type === 'escalateStep' || step.action.type === 'escalateTask' || step.action.type === 'sendReferral') run(step)
      else toast(`Message sent to ${draft.recipient}. Logged in the access log.`)
    }
    setSent(true)
  }

  return (
    <>
      <header className="flex items-center justify-between border-b px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-accent" aria-hidden />
          <h2 className="text-sm font-semibold text-navy">Assist (demo)</h2>
          <span className="text-[12px] text-muted">· {patient.name}</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-md text-muted hover:bg-panel">
          <X size={16} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <section>
          <h3 className="mb-2 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Case summary</h3>
          <p className="min-h-[4.5rem] whitespace-pre-line text-sm leading-relaxed">{typedSummary}</p>
        </section>

        <section>
          <h3 className="mb-2 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Suggested next step</h3>
          {snap.step ? (
            <div className="rounded-md bg-tint px-3.5 py-3">
              <p className="flex items-center gap-2 text-sm font-medium"><StatusDot status={snap.step.status} />{snap.step.title}</p>
              <p className="mt-0.5 pl-4 text-[13px] text-muted">{snap.step.why}</p>
            </div>
          ) : <p className="text-sm text-muted">Nothing needs action for this patient right now.</p>}
        </section>

        {snap.draft && (
          <section>
            <h3 className="mb-2 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Draft message</h3>
            <p className="mb-1.5 text-[13px] text-muted">To {snap.draft.recipient}</p>
            <div className="min-h-48 whitespace-pre-wrap rounded-md border bg-panel px-3.5 py-3 text-sm leading-relaxed">{typedDraft}</div>
            <div className="mt-3 flex gap-2">
              <Button onClick={copy}>{copied ? <><Check size={14} />Copied</> : <><Copy size={14} />Copy</>}</Button>
              <Button variant="primary" onClick={send} disabled={sent}>
                {sent ? <><Check size={14} />Sent</> : <><Send size={14} />{snap.draft.sendLabel}</>}
              </Button>
            </div>
          </section>
        )}
      </div>

      <footer className="border-t px-5 py-3 text-[12px] text-muted">
        Rule-based on this record's data. No AI service is called, and nothing leaves the browser.
      </footer>
    </>
  )
}

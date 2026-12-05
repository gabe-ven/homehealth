import { AnimatePresence, motion } from 'framer-motion'
import { FlaskConical, Search, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../components/ui'
import { formatDob, identifierLabel } from '../lib/identity'
import { roleById, youCanSee } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'

const input = 'h-9 w-full rounded-md border bg-white px-3 font-normal focus:border-accent focus:outline-none'

/**
 * Home screen for every role except the concierge. ID + date of birth must match, and the role's
 * organization must be on the patient's care team. A miss shows one message either way, so the
 * screen never reveals whether a patient exists.
 */
export function PatientLookup() {
  const { state, lookup } = useAppStore()
  const navigate = useNavigate()
  const role = roleById(state.currentRole)
  const [id, setId] = useState('')
  const [dob, setDob] = useState('')
  const [error, setError] = useState(false)
  // Phones: the demo helper pops up as a bottom sheet on arrival instead of a collapsed dropdown.
  const [isPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches)
  const [sheetOpen, setSheetOpen] = useState(isPhone)
  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!id.trim() || !dob) { setError(true); return }
    const patientId = lookup(id, dob)
    if (patientId) navigate(`/view/${patientId}`)
    else setError(true)
  }

  // Demo helper: each patient's ID in this role's own system (or the CareBridge ID).
  const samples = state.patients.filter((p) => p.dob).map((p) => ({
    p, value: (role.ownId && p.identifiers.find((i) => i.kind === role.ownId && i.linked)?.value) || p.cbId,
  }))

  const pick = (value: string, dob: string) => { setId(value); setDob(dob); setError(false) }

  return (
    <div className="mx-auto mt-4 max-w-md sm:mt-10">
      <form onSubmit={submit} noValidate aria-label="Find a patient" className="overflow-hidden card">
        <header className="border-b px-6 py-5">
          <span aria-hidden className="mb-3 grid size-10 place-items-center rounded-xl bg-tint text-accent"><Search size={19} /></span>
          <h1 className="text-xl font-semibold tracking-tight text-navy">Find a patient</h1>
          <p className="mt-1 text-sm text-muted">{role.person} · {role.label}, {role.orgName}</p>
        </header>
        <div className="grid gap-4 px-6 py-5">
          <label className="grid gap-1 text-sm font-medium">
            Patient ID (CareBridge ID or your own ID)
            <input value={id} onChange={(e) => { setId(e.target.value); setError(false) }} autoFocus={!isPhone}
              placeholder={role.ownId ? `CB-000123 or your ${identifierLabel(role.ownId).toLowerCase()}` : 'CB-000123'}
              className={`${input} mono placeholder:font-sans`} autoComplete="off" spellCheck={false} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Date of birth
            <input type="date" value={dob} onChange={(e) => { setDob(e.target.value); setError(false) }} className={`${input} num`} />
          </label>
          {error && (
            <p role="alert" className="rounded-md border border-bad/30 bg-bad/5 px-3 py-2 text-sm text-bad">
              No patient found or not authorized
            </p>
          )}
          <Button variant="primary" type="submit" className="h-9 w-full">Look up</Button>
        </div>
        <p className="border-t bg-panel px-6 py-3 text-[12px] text-muted">
          <span className="font-medium text-ink">You can see:</span> {youCanSee(role.id)}. Every lookup is recorded in the patient's access log.
        </p>
      </form>

      <section aria-label="How access works" className="mt-4 rounded-md border bg-white px-5 py-4">
        <h2 className="text-sm font-semibold text-navy">How access works</h2>
        <ol className="mt-1.5 grid gap-1 text-[13px] text-muted">
          <li>1. You're signed in as a verified member of your organization.</li>
          <li>2. Your organization must be on this patient's care team (or have the patient's consent).</li>
          <li>3. You only see what your role needs. Every lookup is logged.</li>
        </ol>
      </section>

      {/* Presenter helper, collapsed so the page itself never lists patients. */}
      <details className="mt-6 hidden px-1 md:block">
        <summary className="cursor-pointer text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Demo helper · made-up IDs</summary>
        <div className="mt-2"><SampleList samples={samples} orgName={role.orgName} onPick={pick} /></div>
      </details>
      <button type="button" onClick={() => setSheetOpen(true)}
        className="mt-6 inline-flex items-center gap-1.5 px-1 text-[12px] font-medium uppercase tracking-[0.04em] text-muted md:hidden">
        <FlaskConical size={13} aria-hidden />Demo helper · made-up IDs
      </button>

      <AnimatePresence>
        {sheetOpen && (
          <motion.div className="fixed inset-0 z-50 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <div className="absolute inset-0 bg-d-navy/25" onClick={() => setSheetOpen(false)} aria-hidden />
            <motion.div role="dialog" aria-modal="true" aria-label="Demo helper"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.22, ease: 'easeOut' }}
              className="absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-white px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[var(--shadow-float)]">
              <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-navy">Demo helper</h2>
                  <p className="text-[13px] text-muted">Made-up patients. Tap one to fill the form.</p>
                </div>
                <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-panel"><X size={18} aria-hidden /></button>
              </div>
              <SampleList samples={samples} orgName={role.orgName} onPick={(v, d) => { pick(v, d); setSheetOpen(false) }} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

type Sample = { p: { id: string; name: string; dob: string | null }; value: string }

function SampleList({ samples, orgName, onPick }: { samples: Sample[]; orgName: string; onPick: (value: string, dob: string) => void }) {
  return (
    <>
      <div className="grid gap-1.5">
        {samples.map(({ p, value }) => (
          <button key={p.id} type="button" onClick={() => onPick(value, p.dob!)}
            className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border bg-white px-3 py-2.5 text-left text-sm hover:bg-panel">
            <span className="font-medium">{p.name}</span>
            <span className="mono text-muted">{value}</span>
            <span className="num ml-auto text-[12px] text-muted">Born {formatDob(p.dob!)}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-subtle">Fills the form. You'll only get in where {orgName} is on the patient's care team.</p>
    </>
  )
}

import { Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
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

  return (
    <div className="mx-auto mt-10 max-w-md">
      <form onSubmit={submit} noValidate aria-label="Find a patient" className="overflow-hidden card">
        <header className="border-b px-6 py-5">
          <span aria-hidden className="mb-3 grid size-10 place-items-center rounded-xl bg-tint text-accent"><Search size={19} /></span>
          <h1 className="text-xl font-semibold tracking-tight text-navy">Find a patient</h1>
          <p className="mt-1 text-sm text-muted">{role.person} · {role.label}, {role.orgName}</p>
        </header>
        <div className="grid gap-4 px-6 py-5">
          <label className="grid gap-1 text-sm font-medium">
            Patient ID (CareBridge ID or your own ID)
            <input value={id} onChange={(e) => { setId(e.target.value); setError(false) }} autoFocus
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
      <details className="mt-6 px-1">
        <summary className="cursor-pointer text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Demo helper · made-up IDs</summary>
        <div className="mt-2">
        <div className="grid gap-1.5">
          {samples.map(({ p, value }) => (
            <button key={p.id} type="button" onClick={() => { setId(value); setDob(p.dob!); setError(false) }}
              className="flex items-center gap-3 rounded-md border bg-white px-3 py-2 text-left text-sm hover:bg-panel">
              <span className="font-medium">{p.name}</span>
              <span className="mono text-muted">{value}</span>
              <span className="num ml-auto text-[12px] text-muted">Born {formatDob(p.dob!)}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-subtle">Fills the form. You'll only get in where {role.orgName} is on the patient's care team.</p>
        </div>
      </details>
    </div>
  )
}

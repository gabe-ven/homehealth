import { Lock } from 'lucide-react'
import { Fragment, useState, type FormEvent } from 'react'
import { conciergeById } from '../lib/permissions'
import { Link, useNavigate } from 'react-router-dom'
import { Button, PageHeader, StatusDot, TABLE, TD, TH } from '../components/ui'
import { HandoffMap } from '../components/patient/HandoffMap'
import { HANDOFF_DOT, HANDOFF_LABEL, handoffDots, type HandoffDot } from '../lib/handoffs'
import { formatShort } from '../lib/date'
import { useAppStore, type NewPatientInput } from '../store/AppStore'
import { matches, useSearch } from '../store/SearchContext'
import { countByStatus, daysSinceDischarge, openTaskRows } from '../store/selectors'

const th = TH
const td = TD

export function PatientsPage() {
  const { state, fullState } = useAppStore()
  const { query } = useSearch()
  // A search can find a patient on someone else's caseload; it opens to "Not on your caseload".
  const others = query.trim() ? fullState.patients.filter((p) => !state.patients.some((x) => x.id === p.id) && matches(query, p.name, p.cbId)) : []
  const [adding, setAdding] = useState(false)
  const [mapId, setMapId] = useState('pt-john')
  const mapPatient = state.patients.find((x) => x.id === mapId) ?? state.patients[0]
  const rows = openTaskRows(state)
  const patients = state.patients.filter((p) => matches(query, p.name, p.condition, p.caregiver))

  return (
    <>
      <PageHeader
        title="Patients"
        meta={`${state.patients.length} ${state.patients.length === 1 ? 'patient' : 'patients'} on ${conciergeById(state.conciergeId).person}'s caseload`}
        actions={!adding && <Button variant="primary" onClick={() => setAdding(true)}>New patient</Button>}
      />

      {adding && <NewPatientForm onCancel={() => setAdding(false)} />}

      {others.map((p) => (
        <div key={p.id} className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-white px-4 py-3 text-sm">
          <Lock size={15} className="text-muted" aria-hidden />
          <span><b className="font-medium">{p.name}</b> <span className="mono text-xs text-muted">{p.cbId}</span></span>
          <span className="text-muted">Not on your caseload · unassigned</span>
          <Link to={`/patients/${p.id}`} className="ml-auto font-medium text-bad hover:underline">Emergency access…</Link>
        </div>
      ))}

      <div className="overflow-x-auto card">
        <table className={TABLE}>
          <thead>
            <tr>
              {['Patient', 'Handoffs', 'Condition', 'Discharged', 'Who is home to help', 'Open', 'Overdue'].map((h) => <th key={h} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {patients.map((p) => {
              const mine = rows.filter((r) => r.patient.id === p.id)
              const overdue = countByStatus(mine).overdue
              return (
                <tr key={p.id} className="hover:bg-panel">
                  <td className={td}>
                    <div className="whitespace-nowrap">
                      <Link to={`/patients/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>
                      <span className="ml-1.5 text-subtle">{p.age}</span>
                    </div>
                  </td>
                  <td className={td}><HandoffTrack patientId={p.id} dots={handoffDots(state, p)} /></td>
                  <td className={`${td} min-w-[180px]`}><div className="line-clamp-2">{p.condition}</div></td>
                  <td className={td}>
                    <div className="num whitespace-nowrap">{formatShort(p.dischargeDate)} <span className="text-muted">· Day {daysSinceDischarge(p, state.today)}</span></div>
                  </td>
                  <td className={`${td} min-w-[160px]`}><div className="line-clamp-2 text-muted">{p.caregiver}</div></td>
                  <td className={`${td} num`}>{mine.length}</td>
                  <td className={`${td} num`}>{overdue > 0 ? <span className="font-medium text-bad">{overdue}</span> : <span className="text-subtle">0</span>}</td>
                </tr>
              )
            })}
            {!patients.length && <tr><td colSpan={7} className="px-4 py-12 text-center text-muted">No patients match.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        <span>Handoffs: Referral → Med list → Equipment → Home</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="on_track" />Done</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="due_soon" />Waiting</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="overdue" />Overdue</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="none" />Nothing yet</span>
      </p>

      {mapPatient && (
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-navy">Handoff map preview</h2>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">Patient</span>
              <select value={mapPatient.id} onChange={(e) => setMapId(e.target.value)}
                className="h-8 rounded-md border bg-white px-2 focus:border-accent focus:outline-none">
                {state.patients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          </div>
          <HandoffMap patient={mapPatient} />
        </div>
      )}
    </>
  )
}

/** Four dots joined by a hairline: the patient's handoffs at a glance. Each dot opens its tab. */
function HandoffTrack({ patientId, dots }: { patientId: string; dots: HandoffDot[] }) {
  return (
    <div className="flex items-center" aria-label={dots.map((d) => `${d.label}: ${HANDOFF_LABEL[d.state].toLowerCase()}`).join('. ')}>
      {dots.map((d, i) => (
        <Fragment key={d.key}>
          {i > 0 && <span aria-hidden className="h-px w-5 bg-line-strong" />}
          <Link
            to={`/patients/${patientId}/${d.key}`}
            title={`${d.label}: ${HANDOFF_LABEL[d.state].toLowerCase()} · ${d.detail}`}
            onClick={(e) => e.stopPropagation()}
            className="grid size-5 place-items-center rounded-full hover:bg-panel"
          >
            <StatusDot status={HANDOFF_DOT[d.state]} className="size-2.5" />
          </Link>
        </Fragment>
      ))}
    </div>
  )
}

const input = 'h-8 w-full rounded-md border bg-white px-2.5 font-normal focus:border-accent focus:outline-none'

function NewPatientForm({ onCancel }: { onCancel: () => void }) {
  const { state, createPatient } = useAppStore()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', age: '', condition: '', dischargeDate: state.today, caregiver: '', familyRelation: '' })
  const [tried, setTried] = useState(false)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  const age = Number(form.age)
  const errors: Partial<Record<keyof typeof form, string>> = {}
  if (!form.name.trim()) errors.name = 'Enter a name.'
  if (!form.age || !Number.isInteger(age) || age < 0 || age > 120) errors.age = 'Enter an age from 0 to 120.'
  if (!form.dischargeDate) errors.dischargeDate = 'Choose a discharge date.'
  if (!form.familyRelation.trim()) errors.familyRelation = 'Who texts the concierge, e.g. daughter.'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (Object.keys(errors).length) return
    const data: NewPatientInput = { ...form, age }
    const id = createPatient(data)
    navigate(`/patients/${id}/referral`)
  }

  const field = (k: keyof typeof form, label: string, el: React.ReactNode, hint?: string) => (
    <label className="grid content-start gap-1 text-sm font-medium">
      {label}
      {el}
      {tried && errors[k] ? <span className="font-normal text-bad">{errors[k]}</span> : hint && <span className="font-normal text-muted">{hint}</span>}
    </label>
  )

  return (
    <form onSubmit={submit} noValidate aria-label="New patient" className="mb-8 overflow-hidden card">
      <header className="border-b px-4 py-3">
        <h2 className="text-sm font-semibold text-navy">New patient</h2>
        <p className="text-sm text-muted">Creates a record with the same tabs, an empty referral and the first two handoff tasks in Today.</p>
      </header>
      <div className="grid gap-4 px-4 py-4 md:grid-cols-2 xl:grid-cols-3">
        {field('name', 'Full name', <input id="np-name" className={input} value={form.name} onChange={set('name')} autoFocus />)}
        {field('age', 'Age', <input id="np-age" className={input} inputMode="numeric" value={form.age} onChange={set('age')} />)}
        {field('dischargeDate', 'Discharge date', <input id="np-discharge" type="date" className={input} value={form.dischargeDate} onChange={set('dischargeDate')} />)}
        {field('condition', 'Condition', <input id="np-condition" className={input} value={form.condition} onChange={set('condition')} placeholder="e.g. Hip replacement" />)}
        {field('caregiver', 'Who is home to help', <input id="np-caregiver" className={input} value={form.caregiver} onChange={set('caregiver')} placeholder="e.g. Her daughter, evenings" />, 'Fills that piece of the referral.')}
        {field('familyRelation', 'Family contact', <input id="np-family" className={input} value={form.familyRelation} onChange={set('familyRelation')} placeholder="e.g. daughter" />, 'Who texts the concierge in the Family App.')}
      </div>
      <footer className="flex justify-end gap-2 border-t bg-panel px-4 py-3">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary">Create patient</Button>
      </footer>
    </form>
  )
}

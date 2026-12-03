import { Fragment, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, PageHeader, StatusDot, TABLE, TD, TH } from '../components/ui'
import { handoffDots, type HandoffDot } from '../lib/handoffs'
import { formatShort } from '../lib/date'
import { useAppStore, type NewPatientInput } from '../store/AppStore'
import { matches, useSearch } from '../store/SearchContext'
import { countByStatus, daysSinceDischarge, openTaskRows } from '../store/selectors'

const th = TH
const td = TD

export function PatientsPage() {
  const { state } = useAppStore()
  const { query } = useSearch()
  const [adding, setAdding] = useState(false)
  const rows = openTaskRows(state)
  const patients = state.patients.filter((p) => matches(query, p.name, p.condition, p.caregiver))

  return (
    <>
      <PageHeader
        title="Patients"
        meta={`${state.patients.length} patients assigned to Maria Lopez`}
        actions={!adding && <Button variant="primary" onClick={() => setAdding(true)}>New patient</Button>}
      />

      {adding && <NewPatientForm onCancel={() => setAdding(false)} />}

      <div className="overflow-x-auto rounded-md border">
        <table className={`${TABLE} table-fixed`}>
          <colgroup>
            <col className="w-[17%]" /><col className="w-[180px]" /><col className="w-[20%]" /><col className="w-[15%]" />
            <col className="w-[18%]" /><col className="w-[90px]" /><col className="w-[100px]" />
          </colgroup>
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
                    <div className="truncate" title={`${p.name}, ${p.age}`}>
                      <Link to={`/patients/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>
                      <span className="ml-1.5 text-subtle">{p.age}</span>
                    </div>
                  </td>
                  <td className={td}><HandoffTrack patientId={p.id} dots={handoffDots(state, p)} /></td>
                  <td className={td}><div className="truncate" title={p.condition}>{p.condition}</div></td>
                  <td className={td}>
                    <div className="truncate num">{formatShort(p.dischargeDate)} <span className="text-muted">· Day {daysSinceDischarge(p, state.today)}</span></div>
                  </td>
                  <td className={td}><div className="truncate text-muted" title={p.caregiver}>{p.caregiver}</div></td>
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
        <span className="inline-flex items-center gap-1.5"><StatusDot status="on_track" />Done or on track</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="due_soon" />Waiting</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="overdue" />Overdue or at risk</span>
        <span className="inline-flex items-center gap-1.5"><StatusDot status="none" />Nothing yet</span>
      </p>
    </>
  )
}

/** Four dots joined by a hairline: the patient's handoffs at a glance. Each dot opens its tab. */
function HandoffTrack({ patientId, dots }: { patientId: string; dots: HandoffDot[] }) {
  return (
    <div className="flex items-center" aria-label={dots.map((d) => `${d.label}: ${d.detail}`).join('. ')}>
      {dots.map((d, i) => (
        <Fragment key={d.key}>
          {i > 0 && <span aria-hidden className="h-px w-5 bg-line-strong" />}
          <Link
            to={`/patients/${patientId}/${d.key}`}
            title={`${d.label}: ${d.detail}`}
            onClick={(e) => e.stopPropagation()}
            className="grid size-5 place-items-center rounded-full hover:bg-panel"
          >
            <StatusDot status={d.status} className="size-2.5" />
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
    <form onSubmit={submit} noValidate aria-label="New patient" className="mb-8 overflow-hidden rounded-md border">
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

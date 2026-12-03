import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatLong } from '../../lib/date'
import { useAppStore } from '../../store/AppStore'
import { daysSinceDischarge } from '../../store/selectors'
import type { Patient } from '../../types'
import { Button } from '../ui'

export function PatientHeader({ patient, onAssist }: { patient: Patient; onAssist: () => void }) {
  const { state } = useAppStore()
  const facts: [string, string, boolean?][] = [
    ['Discharged', formatLong(patient.dischargeDate), true],
    ['Since discharge', `Day ${daysSinceDischarge(patient, state.today)}`, true],
    ['Concierge', patient.conciergeName],
    ['Home help', patient.caregiver],
  ]

  return (
    <div className="mb-6">
      <p className="mb-2 text-[13px] text-muted">
        <Link to="/patients" className="hover:text-ink">Patients</Link> <span className="text-subtle">/</span> {patient.name}
      </p>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-2xl font-semibold tracking-tight text-navy">{patient.name}</h1>
          <span className="text-muted">{patient.age} · {patient.condition}</span>
        </div>
        <Button onClick={onAssist} className="border-accent/30 bg-tint text-accent hover:bg-[#E3EDFF]">
          <Sparkles size={14} aria-hidden />Assist
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-line lg:grid-cols-4">
        {facts.map(([k, v, mono]) => (
          <div key={k} className="bg-white px-4 py-3">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className={`truncate font-medium ${mono ? 'num' : ''}`} title={v}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

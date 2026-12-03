import { ChevronDown, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatLong } from '../../lib/date'
import { formatDob, IDENTIFIER_KINDS, identifierOrgName } from '../../lib/identity'
import { youCanSee } from '../../lib/permissions'
import { useAppStore } from '../../store/AppStore'
import { daysSinceDischarge } from '../../store/selectors'
import type { Patient } from '../../types'
import { Button, Tag } from '../ui'
import { CareTeamAccess } from './CareTeamAccess'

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
        <div className="flex items-center gap-3">
          {patient.photo && <img src={patient.photo} alt="" className="size-10 rounded-full object-cover object-top ring-1 ring-line" />}
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h1 className="text-2xl font-semibold tracking-tight text-navy">{patient.name}</h1>
              <span className="text-muted">{patient.age} · {patient.condition}</span>
            </div>
            <p className="text-[13px] text-muted">
              <span className="mono text-ink" title="CareBridge ID">{patient.cbId}</span>
              {patient.dob && <> · Born <span className="num">{formatDob(patient.dob)}</span></>}
              {' · '}<span className="font-medium text-ink">You can see:</span> {youCanSee(state.currentRole)}
              {' · '}<Link to="/permissions" className="text-accent hover:underline">Who else can</Link>
            </p>
          </div>
        </div>
        <Button onClick={onAssist} className="border-accent/30 bg-tint text-accent hover:bg-[#E3EDFF]">
          <Sparkles size={14} aria-hidden />Assist
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden card bg-line lg:grid-cols-4">
        {facts.map(([k, v, mono]) => (
          <div key={k} className="bg-white px-4 py-3">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className={`truncate font-medium ${mono ? 'num' : ''}`} title={v}>{v}</dd>
          </div>
        ))}
      </dl>

      <PatientIds patient={patient} />
      <CareTeamAccess patient={patient} />
    </div>
  )
}

/** The ID each organization keeps this patient under, all linked to one CareBridge ID. */
function PatientIds({ patient }: { patient: Patient }) {
  const { state, setIdentifierLinked } = useAppStore()
  const [open, setOpen] = useState(true)
  const orgName = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const linked = patient.identifiers.filter((i) => i.linked).length

  return (
    <section aria-label="IDs" className="mt-3 overflow-hidden card">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-panel">
        <h2 className="text-sm font-semibold text-navy">IDs</h2>
        <span className="text-[13px] text-muted">
          {linked} of {IDENTIFIER_KINDS.length} linked to <span className="mono">{patient.cbId}</span>
        </span>
        <ChevronDown size={16} aria-hidden className={`ml-auto text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <ul className="grid gap-px border-t bg-line sm:grid-cols-2 xl:grid-cols-3">
            {IDENTIFIER_KINDS.map(({ kind, label }) => {
              const idf = patient.identifiers.find((i) => i.kind === kind)
              return (
                <li key={kind} className="flex items-start justify-between gap-3 bg-white px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[12px] text-muted">{identifierOrgName(kind, orgName)}</p>
                    <p className="text-[13px] font-medium">{label}</p>
                    <p className={`truncate text-[13px] ${!idf ? 'text-subtle' : idf.linked ? 'mono' : 'mono text-subtle line-through decoration-line-strong'}`}>
                      {idf?.value ?? 'Not on file'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {idf?.linked ? <Tag tone="ok">Linked</Tag> : <Tag tone="gray">Not linked</Tag>}
                    {idf && (
                      <button type="button" onClick={() => setIdentifierLinked(patient.id, kind, !idf.linked)}
                        className="text-[12px] text-accent hover:underline">
                        {idf.linked ? 'Unlink' : 'Link'}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="border-t bg-panel px-4 py-1.5 text-[12px] text-muted">
            Made-up demo IDs. CareBridge never stores Social Security numbers. Every link and unlink is recorded in the Access log.
          </p>
        </>
      )}
    </section>
  )
}

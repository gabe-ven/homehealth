import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { formatShort } from '../../lib/date'
import { orgDisplayName } from '../../lib/permissions'
import { useAppStore } from '../../store/AppStore'
import type { Patient } from '../../types'
import { Tag } from '../ui'

type Status = { tone: 'ok' | 'warn' | 'gray'; label: string; active: boolean }

/**
 * Concierge: who is on this patient's care team. Lookups succeed only for organizations marked Active;
 * family access also needs the patient's consent. Every grant, removal and consent change is logged.
 */
export function CareTeamAccess({ patient }: { patient: Patient }) {
  const { state, setCareAccess, setFamilyConsent } = useAppStore()
  const [open, setOpen] = useState(true)

  const rows = patient.organizationIds.flatMap((id) => {
    const org = state.organizations.find((o) => o.id === id)
    if (!org) return []
    const a = state.careAccess.find((x) => x.patientId === patient.id && x.organizationId === id)
    const family = org.kind === 'family'
    const status: Status = a?.active
      ? family && !patient.familyConsent
        ? { tone: 'warn', label: 'Pending consent', active: false }
        : { tone: 'ok', label: `Active since ${formatShort(a.since?.slice(0, 10) ?? a.changedAt.slice(0, 10))}`, active: true }
      : a?.endedAt
        ? { tone: 'gray', label: `Ended on ${formatShort(a.endedAt.slice(0, 10))}`, active: false }
        : { tone: 'gray', label: 'Not on the care team', active: false }
    return [{ org, a, family, status, name: orgDisplayName(org.id, org.name) }]
  })
  const active = rows.filter((r) => r.status.active).length

  return (
    <section aria-label="Care team" className="mt-3 overflow-hidden card">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-panel">
        <h2 className="text-sm font-semibold text-navy">Care team</h2>
        <span className="text-[13px] text-muted">{active} of {rows.length} organizations active · only Active organizations can look this patient up</span>
        <ChevronDown size={16} aria-hidden className={`ml-auto text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="grid gap-px border-t bg-line sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ org, a, family, status, name }) => (
            <li key={org.id} className="flex items-start justify-between gap-3 bg-white px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium" title={name}>{name}</p>
                <p className="text-[12px] text-muted">{org.name === name ? org.system : org.name}</p>
                <div className="mt-1"><Tag tone={status.tone}>{status.label}</Tag></div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1 text-[12px]">
                {a?.active
                  ? <button type="button" onClick={() => setCareAccess(patient.id, org.id, false)} className="text-bad hover:underline">Remove</button>
                  : <button type="button" onClick={() => setCareAccess(patient.id, org.id, true)} className="text-accent hover:underline">Grant</button>}
                {family && a?.active && !patient.familyConsent && (
                  <button type="button" onClick={() => setFamilyConsent(patient.id, true)} className="text-accent hover:underline">Record consent</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

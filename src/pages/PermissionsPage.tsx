import { Card, PageHeader, Tag } from '../components/ui'
import { clockTime, formatShort, formatTime } from '../lib/date'
import { ACTION_LABEL, PERMISSIONS, RECORD_ACTIONS, ROLES, SUPERVISOR, SECTIONS, SNAPSHOT, SNAPSHOT_LABEL, type Grant } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'

const th = 'border-b px-3 py-2 text-left align-bottom text-[12px] font-medium text-muted'
const td = 'border-b px-3 py-2 align-top text-sm'

function GrantCell({ grant }: { grant: Grant | undefined }) {
  if (!grant) return <span className="text-subtle">—</span>
  if (grant.level === 'edit') return <Tag tone="accent">Edit</Tag>
  if (grant.level === 'read') return <Tag tone="gray">Read</Tag>
  return (
    <span className="flex flex-col items-start gap-1">
      <Tag tone="gray">Read</Tag>
      {grant.actions?.map((a) => <Tag key={a} tone="navy">{ACTION_LABEL[a]}</Tag>)}
    </span>
  )
}

/** The concierge's view of who can see what (from lib/permissions.ts) and who is on each patient's care team. */
export function PermissionsPage() {
  const { state, setCareAccess, setFamilyConsent } = useAppStore()
  const stakeholders = ROLES.filter((r) => r.organizationId)
  // Lookups on this caseload (or with no patient found). Other caseloads' lookups belong to their concierge.
  const lookups = state.accessLog.filter((e) => /^(Looked up patient|Patient lookup)/.test(e.action)
    && (!e.patientId || state.patients.some((p) => p.id === e.patientId))).slice().reverse().slice(0, 15)
  const patientName = (id: string) => state.patients.find((p) => p.id === id)?.name

  return (
    <>
      <PageHeader title="Permissions" meta="Each role sees only the sections below, and only for patients whose care team includes its organization." />

      <Card title="What each role can see" sub="Role by section. A dash means the section never renders for that role. Set in one file: src/lib/permissions.ts" className="mb-6">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Section</th>
                {ROLES.map((r) => (
                  <th key={r.id} className={th}>
                    <span className="block font-semibold text-navy">{r.label}</span>
                    <span className="block font-normal">{r.person}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-panel">
                <td className={`${td} whitespace-nowrap font-medium`}>Snapshot<span className="block text-[12px] font-normal text-muted">Beside the record</span></td>
                {ROLES.map((r) => (
                  <td key={r.id} className={`${td} text-[12px] text-muted`}>
                    {r.id === 'concierge' ? 'Full record' : SNAPSHOT[r.id].map((f) => SNAPSHOT_LABEL[f]).join(', ')}
                  </td>
                ))}
              </tr>
              <tr>
                <td className={`${td} whitespace-nowrap font-medium`}>Whole record<span className="block text-[12px] font-normal text-muted">Not tied to a section</span></td>
                {ROLES.map((r) => (
                  <td key={r.id} className={td}>
                    {r.id === 'concierge' ? <Tag tone="accent">Edit</Tag>
                      : RECORD_ACTIONS[r.id]?.length ? <span className="flex flex-col items-start gap-1">{RECORD_ACTIONS[r.id]!.map((a) => <Tag key={a} tone="navy">{ACTION_LABEL[a]}</Tag>)}</span>
                      : <span className="text-subtle">—</span>}
                  </td>
                ))}
              </tr>
              {SECTIONS.map((s) => (
                <tr key={s.id}>
                  <td className={`${td} whitespace-nowrap font-medium`}>{s.label}</td>
                  {ROLES.map((r) => <td key={r.id} className={td}><GrantCell grant={PERMISSIONS[r.id][s.id]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t bg-panel px-4 py-2 text-[12px] text-muted">
          The equipment vendor sees the delivery address and status only: no diagnosis, no meds. Family access also needs the patient's consent on file.
        </p>
      </Card>

      <Card title="Care team access" sub="An organization can open a record only while it's part of that patient's care. Click to grant or remove; every change is logged." className="mb-6">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Role · organization</th>
                {state.patients.map((p) => (
                  <th key={p.id} className={th}><span className="block font-semibold text-navy">{p.name}</span><span className="mono block font-normal">{p.cbId}</span></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stakeholders.map((r) => (
                <tr key={r.id}>
                  <td className={td}><span className="font-medium">{r.label}</span> <span className="text-muted">· {r.orgName}</span></td>
                  {state.patients.map((p) => {
                    // The family member role is John's wife: only John's record has her organization.
                    if (!p.organizationIds.includes(r.organizationId!)) return <td key={p.id} className={`${td} text-subtle`}>—</td>
                    const a = state.careAccess.find((x) => x.patientId === p.id && x.organizationId === r.organizationId)
                    const on = !!a?.active
                    return (
                      <td key={p.id} className={td}>
                        <button type="button" role="switch" aria-checked={on} title={a ? `${a.note} · ${formatShort(a.changedAt.slice(0, 10))}` : 'Never on the care team'}
                          aria-label={`${r.orgName} access to ${p.name}`}
                          onClick={() => setCareAccess(p.id, r.organizationId!, !on)}
                          className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[13px] font-medium ${on ? 'border-ok/30 bg-ok/10 text-ok' : 'bg-white text-muted hover:bg-panel'}`}>
                          <span aria-hidden className={`size-1.5 rounded-full ${on ? 'bg-ok' : 'bg-line-strong'}`} />{on ? 'Has access' : 'No access'}
                        </button>
                        {r.needsConsent && on && !p.familyConsent && <p className="mt-1 text-[12px] text-warn">Blocked: no consent</p>}
                      </td>
                    )
                  })}
                </tr>
              ))}
              <tr>
                <td className={td}><span className="font-medium">Family access consent</span> <span className="text-muted">· signed by the patient</span></td>
                {state.patients.map((p) => (
                  <td key={p.id} className={td}>
                    <button type="button" role="switch" aria-checked={p.familyConsent} aria-label={`Family consent for ${p.name}`}
                      onClick={() => setFamilyConsent(p.id, !p.familyConsent)}
                      className={`inline-flex h-7 items-center rounded-md border px-2 text-[13px] font-medium ${p.familyConsent ? 'border-ok/30 bg-ok/10 text-ok' : 'bg-white text-muted hover:bg-panel'}`}>
                      {p.familyConsent ? 'On file' : 'Not on file'}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <EmergencyReviews />

      <Card title="Recent lookups" sub="Every lookup by every role, found or not. The person looking up sees the same message either way; the reason is kept here.">
        <ul>
          {lookups.map((e) => (
            <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 border-b px-4 py-2 text-sm last:border-b-0 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
              <span className="num text-[12px] text-muted">{formatShort(e.at.slice(0, 10))} · {formatTime(e.at.slice(11))}</span>
              <span className="min-w-0">
                <span className="font-medium">{e.actor}</span>
                <span className="block text-[13px] text-muted">{patientName(e.patientId) ?? 'No matching patient'} · {e.reason}</span>
              </span>
              {e.action.startsWith('Looked up') ? <Tag tone="ok">Opened</Tag> : <Tag tone="bad">Refused</Tag>}
            </li>
          ))}
          {!lookups.length && <li className="px-4 py-6 text-sm text-muted">No lookups yet. Switch role in the top bar to try one.</li>}
        </ul>
      </Card>
    </>
  )
}

/** Your emergency (break-glass) access: each one is a review task for the concierge supervisor. */
function EmergencyReviews() {
  const { state, fullState } = useAppStore()
  const grants = state.emergencyAccess.slice().reverse()
  const now = `${state.today}T${clockTime()}`
  return (
    <Card title="Emergency access" className="mb-6"
      sub={`Records you opened outside your caseload. Each lasts 1 hour, is marked in red in the patient's access log, and goes to ${SUPERVISOR} for review.`}>
      <ul>
        {grants.map((g) => {
          const p = fullState.patients.find((x) => x.id === g.patientId)
          const review = fullState.tasks.find((t) => t.id === g.reviewTaskId)
          const live = g.grantedAt.slice(0, 10) === state.today && now < g.expiresAt
          return (
            <li key={g.id} className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-2.5 text-sm last:border-b-0">
              <span className="min-w-0">
                <span className="font-medium">{p?.name}</span> <span className="mono text-[12px] text-muted">{p?.cbId}</span>
                <span className="block text-[13px] text-muted">“{g.reason}” · {formatShort(g.grantedAt.slice(0, 10))} {formatTime(g.grantedAt.slice(11))}–{formatTime(g.expiresAt.slice(11))}</span>
              </span>
              <span className="flex shrink-0 gap-1.5">
                {live ? <Tag tone="bad">Open now</Tag> : <Tag tone="gray">Ended</Tag>}
                {review?.completedDate ? <Tag tone="ok">Reviewed</Tag> : <Tag tone="warn">Awaiting review</Tag>}
              </span>
            </li>
          )
        })}
        {!grants.length && <li className="px-4 py-5 text-sm text-muted">None. Search for a patient outside your caseload to see how it works.</li>}
      </ul>
    </Card>
  )
}

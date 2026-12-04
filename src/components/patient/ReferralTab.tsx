import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDateTime, formatLong } from '../../lib/date'
import { parseFax } from '../../lib/faxParser'
import { matchPatient, readFaxIdentity, type FieldResult, type MatchLevel } from '../../lib/identity'
import { can, canDo } from '../../lib/permissions'
import { isListStale, matchName } from '../../lib/medReconcile'
import { hasPiece, missingPieces, REFERRAL_PIECES } from '../../lib/referral'
import { useAppStore } from '../../store/AppStore'
import type { InboundFax, Patient, Referral, ReferralPiece } from '../../types'
import { useToast } from '../Toast'
import { Button, Placeholder, StatusLabel, Tag } from '../ui'

/** Roles without the editReferral action (e.g. the home health nurse) get plain text: no fields, no fax import. */
export function ReferralTab({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const referral = state.referrals.find((r) => r.patientId === patient.id)
  if (!referral) {
    return <Placeholder title="No referral on file">This patient has no home health referral yet.</Placeholder>
  }
  if (!canDo(state.currentRole, 'editReferral')) return <ReferralReadOnly referral={referral} />
  return <ReferralEditor referral={referral} patient={patient} />
}

function ReferralReadOnly({ referral }: { referral: Referral }) {
  const { state } = useAppStore()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const missing = missingPieces(referral)
  return (
    <section className="overflow-hidden card" aria-label="Referral">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Home health referral</h2>
          <p className="text-sm text-muted">
            {org(referral.fromOrganizationId)} → {org(referral.toOrganizationId)} · {referral.sentAt ? `Sent ${formatDateTime(referral.sentAt)}` : `Created ${formatLong(referral.createdDate)}, not sent yet`}
          </p>
        </div>
        <Tag tone="gray">Read only</Tag>
      </header>
      <dl>
        {REFERRAL_PIECES.map((p) => (
          <div key={p.key} className="grid gap-1 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-sm font-medium">{p.label}</dt>
            <dd className="text-sm">{referral.pieces[p.key]?.trim() || <Tag tone="bad">Missing</Tag>}</dd>
          </div>
        ))}
      </dl>
      {missing.length > 0 && (
        <p className="border-t bg-panel px-4 py-2 text-[13px] text-muted">The hospital is still completing this referral.</p>
      )}
    </section>
  )
}

function ReferralEditor({ referral, patient }: { referral: Referral; patient: Patient }) {
  const { state, setReferralPiece, sendReferral } = useAppStore()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const missing = missingPieces(referral)
  const sent = !!referral.sentAt
  // Faxes in the intake inbox that haven't been matched to anyone yet.
  const inbox = state.faxInbox.filter((f) => f.status === 'new')
  const canImport = !sent && inbox.length > 0
  const [matching, setMatching] = useState(false)
  const parsed = useMemo(() => (referral.faxText ? parseFax(referral.faxText) : null), [referral.faxText])
  const meds = state.medications.filter((m) => m.patientId === referral.patientId)
  // Use the checked list only while it still matches the source lists.
  const savedList = state.medLists.find((l) => l.patientId === referral.patientId)
  // Roles without the Med list section (the hospital) may insert only their own hospital record's lines.
  const checkedList = can(state.currentRole, 'meds') && savedList && !isListStale(savedList, meds) ? savedList : null

  // Importing starts with the "Match patient" step; the fax fills the form only after a match is confirmed.
  const onImport = () => setMatching(true)

  // Prefer the reconciled checked list; fall back to the hospital record's lines.
  const insertMedList = () => {
    const withDose = (name: string, dose: string | null) => (dose ? `${name} ${dose}` : name)
    const text = checkedList
      ? `${checkedList.items.map((i) => withDose(i.standardName ?? i.namesAsWritten[0], i.dose)).join('; ')}. From the checked med list.`
      : `${meds.filter((m) => m.source === 'hospital').map((m) => {
          const match = matchName(m.nameAsWritten)
          return withDose(match.kind === 'matched' ? match.drug.standardName : m.nameAsWritten, m.dose)
        }).join('; ')}. Checked against the hospital record by ${state.patients.find((p) => p.id === referral.patientId)?.conciergeName ?? 'the concierge'}.`
    setReferralPiece(referral.id, 'checkedMedList', text)
  }

  return (
    // Sized by its container, so it stacks inside the stakeholder view's main column and splits in the wide workspace.
    <div className="@container"><div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="overflow-hidden card" aria-label="Referral">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-navy">Home health referral</h2>
            <p className="text-sm text-muted">
              {org(referral.fromOrganizationId)} → {org(referral.toOrganizationId)} · Created {formatLong(referral.createdDate)}
            </p>
          </div>
          {sent ? <StatusLabel status="on_track">Sent</StatusLabel>
            : missing.length ? <StatusLabel status="overdue">{4 - missing.length} of 4 complete</StatusLabel>
            : <StatusLabel status="on_track">Ready to send</StatusLabel>}
        </header>

        {sent && (
          <p role="status" className="border-b border-l-4 border-l-ok bg-white px-4 py-3 text-sm">
            <b className="font-semibold">Sent to {org(referral.toOrganizationId)}</b> on {formatDateTime(referral.sentAt!)}.
            The related task was closed in Today and the event was logged.
          </p>
        )}

        <ol>
          {REFERRAL_PIECES.map((p, i) => {
            const ok = hasPiece(referral, p.key)
            const fromFax = referral.importedPieces.includes(p.key)
            return (
              <li key={p.key} className={`border-b px-4 py-3 last:border-b-0 ${!ok && referral.faxText ? 'bg-[#fdf3f2]' : ''}`}>
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className={`grid size-5 place-items-center rounded-sm border text-xs ${ok ? 'border-ok text-ok' : 'border-bad text-bad'}`}>
                    {ok ? '✓' : i + 1}
                  </span>
                  <label htmlFor={`piece-${p.key}`} className="font-medium">{p.label}</label>
                  <span className="text-xs text-muted">{p.hint}</span>
                  <span className="ml-auto flex items-center gap-2">
                    {fromFax && <Tag tone="accent">From fax</Tag>}
                    {ok ? <Tag tone="ok">Complete</Tag> : <Tag tone="bad">Missing</Tag>}
                  </span>
                </div>
                <PieceInput
                  id={`piece-${p.key}`}
                  value={referral.pieces[p.key] ?? ''}
                  missing={!ok}
                  disabled={sent}
                  onChange={(v) => setReferralPiece(referral.id, p.key as ReferralPiece, v)}
                />
                {p.key === 'checkedMedList' && !ok && !sent && meds.length > 0 && (
                  <button type="button" onClick={insertMedList} className="mt-1.5 text-sm text-accent hover:underline">
                    {checkedList ? 'Insert checked med list' : 'Insert med list from hospital record'}
                  </button>
                )}
              </li>
            )
          })}
        </ol>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-panel px-4 py-3">
          <p className="text-sm text-muted">
            {sent ? 'Referral complete.'
              : missing.length ? `Send is blocked until all 4 pieces are complete. Missing: ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`
              : 'All 4 pieces complete.'}
          </p>
          <div className="flex gap-2">
            {!sent && (referral.faxText || inbox.length > 0) && (
              <Button onClick={onImport} disabled={!canImport || matching}>
                {!referral.faxText ? 'Import faxed referral' : inbox.length ? `Match next fax (${inbox.length})` : 'Fax imported'}
              </Button>
            )}
            <Button variant="primary" disabled={sent || missing.length > 0} onClick={() => sendReferral(referral.id)}>
              {sent ? 'Sent' : 'Send to agency'}
            </Button>
          </div>
        </footer>
      </section>

      {matching && canImport
        ? <MatchPatientStep patient={patient} inbox={inbox} onClose={() => setMatching(false)} />
        : <FaxPanel referral={referral} parsed={parsed} canImport={canImport} onImport={onImport} />}
    </div></div>
  )
}

const LEVEL_BORDER: Record<MatchLevel, string> = { high: 'border-l-ok', review: 'border-l-warn', none: 'border-l-line-strong' }

const RESULT: Record<FieldResult, [tone: 'ok' | 'warn' | 'bad' | 'gray', label: string]> = {
  match: ['ok', 'Match'], similar: ['warn', 'Similar'], differs: ['bad', 'Differs'], missing: ['gray', 'Missing'],
}

/**
 * Step 1 of an import: compare the fax's name, date of birth and hospital record number with every patient,
 * and have the concierge confirm who it is for before anything is filled in.
 */
function MatchPatientStep({ patient, inbox, onClose }: { patient: Patient; inbox: InboundFax[]; onClose: () => void }) {
  const { state, linkFax, createPatientFromFax } = useAppStore()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [faxId, setFaxId] = useState(inbox[0].id)
  const fax = inbox.find((f) => f.id === faxId) ?? inbox[0]
  const identity = readFaxIdentity(fax.text)
  const match = matchPatient(identity, state.patients)
  const other = match.patient && match.patient.id !== patient.id ? match.patient : null
  const [lead, ...rest] = match.summary.split(/:\s/)

  const link = (to: Patient) => {
    linkFax(fax.id, to.id, match.level === 'high'
      ? match.summary
      : `Concierge reviewed and confirmed the same person. ${match.summary.replace(/^[^:]+:\s*/, '')}`)
    toast(`Fax linked to ${to.name}, ${to.cbId}. Logged in the access log.`)
    onClose()
    // Only the concierge workspace has every patient's page; other roles stay on the record they looked up.
    if (to.id !== patient.id && state.currentRole === 'concierge') navigate(`/patients/${to.id}/referral`)
  }
  const createNew = () => {
    const reason = match.patient
      ? `Concierge reviewed possible match with ${match.patient.name}, ${match.patient.cbId}, and kept them separate`
      : 'No existing patient matched'
    const id = createPatientFromFax(fax.id, reason)
    toast(`New patient created from the fax for ${identity.name ?? 'this patient'}. Logged in the access log.`)
    onClose()
    if (state.currentRole === 'concierge') navigate(`/patients/${id}/referral`)
  }

  return (
    <section className="overflow-hidden card" aria-label="Match patient">
      <header className="border-b bg-panel px-4 py-3">
        <h2 className="text-sm font-semibold text-navy">Match patient</h2>
        <p className="text-sm text-muted">Confirm who this fax is for before it fills the referral.</p>
      </header>

      <fieldset className="border-b px-4 py-3">
        <legend className="sr-only">Fax to match</legend>
        <p className="mb-1.5 text-[12px] text-muted">Fax inbox · {inbox.length} waiting</p>
        <div className="grid gap-1.5">
          {inbox.map((f) => {
            const idn = readFaxIdentity(f.text)
            return (
              <label key={f.id} className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm ${
                f.id === fax.id ? 'border-accent bg-tint' : 'hover:bg-panel'}`}>
                <input type="radio" name="fax" checked={f.id === fax.id} onChange={() => setFaxId(f.id)} className="accent-accent" />
                <span className="mono font-medium">{idn.nameAsWritten ?? 'Name unreadable'}</span>
                <span className="ml-auto text-[12px] text-muted">Received {formatDateTime(f.receivedAt)}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <div role="status" className={`border-b border-l-4 px-4 py-3 text-sm ${LEVEL_BORDER[match.level]}`}>
        <p className="text-[12px] text-muted">Match confidence</p>
        <p><b className="font-semibold">{lead}:</b> {rest.join(': ')}</p>
      </div>

      {match.checks.length > 0 && (
        <div className="overflow-x-auto"><table className="w-full min-w-[480px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-[12px] text-muted">
              <th className="border-b px-4 py-2 font-medium">Compared</th>
              <th className="border-b px-2 py-2 font-medium">On fax</th>
              <th className="border-b px-2 py-2 font-medium">{match.patient!.cbId}</th>
              <th className="border-b px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {match.checks.map((c) => {
              const [tone, label] = RESULT[c.result]
              return (
                <tr key={c.field}>
                  <td className="border-b px-4 py-2">{c.label}</td>
                  <td className="mono border-b px-2 py-2">{c.fax ?? <span className="font-sans text-subtle">Not on fax</span>}</td>
                  <td className="mono border-b px-2 py-2">{c.record ?? <span className="font-sans text-subtle">Not on file</span>}</td>
                  <td className="border-b px-4 py-2 text-right"><Tag tone={tone}>{label}</Tag></td>
                </tr>
              )
            })}
          </tbody>
        </table></div>
      )}

      {other && (
        <p className="border-b px-4 py-2.5 text-sm text-muted">
          This fax looks like it is for {other.name}, not {patient.name}.
        </p>
      )}

      <footer className="flex flex-wrap items-center justify-end gap-2 bg-panel px-4 py-3">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        {match.level === 'high' && match.patient && (
          <Button variant="primary" onClick={() => link(match.patient!)}>
            {other ? `Link to ${other.name}` : 'Confirm match and fill referral'}
          </Button>
        )}
        {match.level === 'review' && match.patient && (
          <>
            <Button onClick={createNew}>Create new patient</Button>
            <Button variant="primary" onClick={() => link(match.patient!)}>Link to {match.patient.name}</Button>
          </>
        )}
        {match.level === 'none' && <Button variant="primary" onClick={createNew}>Create new patient</Button>}
      </footer>
    </section>
  )
}

function PieceInput({ id, value, missing, disabled, onChange }: {
  id: string; value: string; missing: boolean; disabled: boolean; onChange: (v: string) => void
}) {
  return (
    <textarea
      id={id}
      rows={2}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder={missing ? 'Missing' : ''}
      className={`w-full resize-y rounded-md border bg-white px-2.5 py-1.5 text-sm focus:border-accent focus:outline-none disabled:bg-panel disabled:text-ink ${
        missing ? 'border-bad placeholder:text-bad/60' : 'border-line-strong'
      }`}
    />
  )
}

function FaxPanel({ referral, parsed, canImport, onImport }: {
  referral: Referral; parsed: ReturnType<typeof parseFax> | null; canImport: boolean; onImport: () => void
}) {
  if (!referral.faxText || !parsed) {
    return (
      <section className="rounded-md border bg-panel p-4" aria-label="Faxed referral">
        <h2 className="text-sm font-semibold text-navy">Faxed referral</h2>
        <p className="mt-1 text-sm text-muted">
          The hospital sent this referral by fax. Import it to fill the pieces it contains and see what's still missing.
        </p>
        {canImport && <Button className="mt-3" onClick={onImport}>Import faxed referral</Button>}
      </section>
    )
  }

  const used = new Set(parsed.usedLines)
  const problemLines = new Set(parsed.problems.flatMap((p) => (p.line === null ? [] : [p.line])))
  const foundCount = Object.keys(parsed.found).length

  return (
    <section className="overflow-hidden card" aria-label="Faxed referral">
      <header className="border-b bg-panel px-4 py-3">
        <h2 className="text-sm font-semibold text-navy">Faxed referral</h2>
        <p className="text-sm text-muted">Read with simple text parsing. Found {foundCount} of 4 pieces.</p>
      </header>
      {parsed.problems.length > 0 && (
        <ul className="border-b px-4 py-2.5 text-sm">
          {parsed.problems.map((p, i) => (
            <li key={i} className="flex gap-2 py-0.5 text-bad"><span aria-hidden>!</span>{p.message}</li>
          ))}
        </ul>
      )}
      <pre className="max-h-[32rem] overflow-auto bg-white py-2 font-mono text-[0.8rem] leading-relaxed">
        {referral.faxText.split('\n').map((line, i) => (
          <div
            key={i}
            className={`border-l-[3px] px-3 ${
              problemLines.has(i) ? 'border-bad bg-[#fdf3f2] text-bad'
              : used.has(i) ? 'border-accent bg-[#eef3fc]'
              : 'border-transparent text-muted'
            }`}
          >
            {line || ' '}
          </div>
        ))}
      </pre>
      <p className="flex gap-4 border-t px-4 py-2 text-xs text-muted">
        <span><span className="mr-1.5 inline-block h-2.5 w-1 bg-accent align-middle" />Filled a piece</span>
        <span><span className="mr-1.5 inline-block h-2.5 w-1 bg-bad align-middle" />Problem</span>
      </p>
    </section>
  )
}

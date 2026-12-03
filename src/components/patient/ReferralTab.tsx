import { useMemo } from 'react'
import { SAMPLE_FAXES } from '../../data/seed'
import { formatDateTime, formatLong } from '../../lib/date'
import { parseFax } from '../../lib/faxParser'
import { isListStale, matchName } from '../../lib/medReconcile'
import { hasPiece, missingPieces, REFERRAL_PIECES } from '../../lib/referral'
import { useAppStore } from '../../store/AppStore'
import type { Patient, Referral, ReferralPiece } from '../../types'
import { Button, Placeholder, StatusLabel, Tag } from '../ui'

export function ReferralTab({ patient }: { patient: Patient }) {
  const { state } = useAppStore()
  const referral = state.referrals.find((r) => r.patientId === patient.id)
  if (!referral) {
    return <Placeholder title="No referral on file">This patient has no home health referral yet.</Placeholder>
  }
  return <ReferralEditor referral={referral} />
}

function ReferralEditor({ referral }: { referral: Referral }) {
  const { state, setReferralPiece, importFax, sendReferral } = useAppStore()
  const org = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
  const missing = missingPieces(referral)
  const sent = !!referral.sentAt
  const sampleFax = SAMPLE_FAXES[referral.id]
  const parsed = useMemo(() => (referral.faxText ? parseFax(referral.faxText) : null), [referral.faxText])
  const meds = state.medications.filter((m) => m.patientId === referral.patientId)
  // Use the checked list only while it still matches the source lists.
  const savedList = state.medLists.find((l) => l.patientId === referral.patientId)
  const checkedList = savedList && !isListStale(savedList, meds) ? savedList : null

  const onImport = () => {
    if (!sampleFax) return
    importFax(referral.id, sampleFax, parseFax(sampleFax))
  }

  // Prefer the reconciled checked list; fall back to the hospital record's lines.
  const insertMedList = () => {
    const withDose = (name: string, dose: string | null) => (dose ? `${name} ${dose}` : name)
    const text = checkedList
      ? `${checkedList.items.map((i) => withDose(i.standardName ?? i.namesAsWritten[0], i.dose)).join('; ')}. From the checked med list.`
      : `${meds.filter((m) => m.source === 'hospital').map((m) => {
          const match = matchName(m.nameAsWritten)
          return withDose(match.kind === 'matched' ? match.drug.standardName : m.nameAsWritten, m.dose)
        }).join('; ')}. Checked against the hospital record by Maria Lopez.`
    setReferralPiece(referral.id, 'checkedMedList', text)
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="overflow-hidden rounded-md border" aria-label="Referral">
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
            {sampleFax && !sent && (
              <Button onClick={onImport} disabled={!!referral.faxText}>
                {referral.faxText ? 'Fax imported' : 'Import faxed referral'}
              </Button>
            )}
            <Button variant="primary" disabled={sent || missing.length > 0} onClick={() => sendReferral(referral.id)}>
              {sent ? 'Sent' : 'Send to agency'}
            </Button>
          </div>
        </footer>
      </section>

      <FaxPanel referral={referral} parsed={parsed} canImport={!!sampleFax && !sent} onImport={onImport} />
    </div>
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
    <section className="overflow-hidden rounded-md border" aria-label="Faxed referral">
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

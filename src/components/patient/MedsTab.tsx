import { useMemo, useState, type FormEvent } from 'react'
import { formatDateTime, plural } from '../../lib/date'
import { DRUGS } from '../../lib/drugDictionary'
import { isListStale, matchName, reconcile, SOURCE_LABEL, SOURCES, type MedGroup } from '../../lib/medReconcile'
import { useAppStore } from '../../store/AppStore'
import type { CheckedMedList, MedicationSource, Patient } from '../../types'
import { Button, Tag, TH } from '../ui'

const th = TH
const td = 'border-b px-3 py-2.5 align-top'

export function MedsTab({ patient }: { patient: Patient }) {
  const { state, mergeMedList, removeMedication } = useAppStore()
  const meds = useMemo(() => state.medications.filter((m) => m.patientId === patient.id), [state.medications, patient.id])
  const groups = useMemo(() => reconcile(meds), [meds])
  const checked = state.medLists.find((l) => l.patientId === patient.id) ?? null
  const [showResult, setShowResult] = useState(false)

  const sources = SOURCES.filter((s) => s !== 'added' || meds.some((m) => m.source === 'added'))
  const stale = checked ? isListStale(checked, meds) : false

  return (
    <div className="grid gap-6">
      <section aria-label="Source lists" className="overflow-hidden rounded-md border">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-navy">Medication lists from {sources.length === 4 ? '3 sources + added' : '3 sources'}</h2>
            <p className="text-sm text-muted">Exactly as each source wrote them · {plural(meds.length, 'line')}</p>
          </div>
          <Button variant="primary" onClick={() => setShowResult(true)} disabled={!meds.length}>
            {checked ? 'Reconcile again' : 'Reconcile'}
          </Button>
        </header>
        <div className={`grid divide-x sm:grid-cols-2 ${sources.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
          {sources.map((s) => {
            const list = meds.filter((m) => m.source === s)
            return (
              <div key={s} className="min-w-0">
                <h3 className="flex justify-between border-b bg-panel px-4 py-1.5 text-xs font-semibold text-navy">
                  {SOURCE_LABEL[s]} <span className="font-normal text-muted">{list.length}</span>
                </h3>
                <ul className="px-4 py-1">
                  {list.map((m) => (
                    <li key={m.id} className="flex items-baseline justify-between gap-3 border-b py-1.5 text-sm last:border-b-0">
                      <span className={`min-w-0 ${s === 'pharmacy' ? 'font-mono text-[0.8rem]' : ''}`}>{m.nameAsWritten}</span>
                      <span className="flex shrink-0 items-baseline gap-2 text-xs text-muted">
                        {m.dose}
                        {s === 'added' && (
                          <button type="button" onClick={() => removeMedication(m.id)} className="text-accent hover:underline">Remove</button>
                        )}
                      </span>
                    </li>
                  ))}
                  {!list.length && <li className="py-1.5 text-sm text-muted">None listed</li>}
                </ul>
              </div>
            )
          })}
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-6">
          {showResult && (
            <ReconcileResult
              groups={groups}
              sources={sources}
              lineCount={meds.length}
              onMerge={() => { mergeMedList(patient.id); setShowResult(false) }}
              onClose={checked ? () => setShowResult(false) : undefined}
            />
          )}
          {!showResult && checked && <CheckedList list={checked} stale={stale} onReconcile={() => setShowResult(true)} />}
          {!showResult && !checked && (
            <section className="rounded-md border bg-panel p-4">
              <h2 className="text-sm font-semibold text-navy">Not reconciled yet</h2>
              <p className="mt-1 max-w-prose text-sm text-muted">
                Reconcile matches every name, in any case or spelling, to one standard drug name. It flags any drug listed
                twice in one source, then lets you merge everything into one checked list.
              </p>
              <Button variant="primary" className="mt-3" onClick={() => setShowResult(true)} disabled={!meds.length}>Reconcile</Button>
            </section>
          )}
        </div>
        <div className="grid gap-6">
          <AddMedication patientId={patient.id} />
          <Dictionary />
        </div>
      </div>
    </div>
  )
}

function MatchTags({ g }: { g: MedGroup }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {g.match.kind === 'matched' && <Tag tone="ok">Standard name matched</Tag>}
      {g.match.kind === 'ambiguous' && <Tag tone="warn">Ambiguous name</Tag>}
      {g.match.kind === 'none' && <Tag tone="warn">No match</Tag>}
      {g.doubleDoseSources.length > 0 && <Tag tone="bad">Possible double dose</Tag>}
      {g.dosesDiffer && <Tag tone="warn">Doses differ</Tag>}
    </div>
  )
}

function ReconcileResult({ groups, sources, lineCount, onMerge, onClose }: {
  groups: MedGroup[]; sources: MedicationSource[]; lineCount: number; onMerge: () => void; onClose?: () => void
}) {
  const doubles = groups.filter((g) => g.doubleDoseSources.length)
  const unmatched = groups.filter((g) => g.match.kind !== 'matched')

  return (
    <section aria-label="Reconciliation" className="overflow-hidden rounded-md border">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Reconciliation</h2>
          <p className="text-sm text-muted">{plural(lineCount, 'line')} from the sources name {plural(groups.length, 'drug')}</p>
        </div>
        {onClose && <Button onClick={onClose}>Back to checked list</Button>}
      </header>

      {(doubles.length > 0 || unmatched.length > 0) && (
        <ul className="grid gap-2 border-b px-4 py-3 text-sm">
          {doubles.map((g) => g.doubleDoseSources.map((s) => {
            const names = g.entries.filter((e) => e.source === s).map((e) => `“${e.nameAsWritten}”`)
            return (
              <li key={g.key + s} className="rounded-md border border-l-[3px] border-l-bad px-3 py-2">
                <b className="font-semibold text-bad">Possible double dose:</b> {names.join(' and ')} on the {SOURCE_LABEL[s].toLowerCase()} are the same drug, {g.title}.
              </li>
            )
          }))}
          {unmatched.map((g) => (
            <li key={g.key} className="rounded-md border border-l-[3px] border-l-warn px-3 py-2">
              <b className="font-semibold text-warn">{g.match.kind === 'ambiguous' ? 'Ambiguous:' : 'No match:'}</b>{' '}
              “{g.entries[0].nameAsWritten}”{' '}
              {g.match.kind === 'ambiguous'
                ? `could be ${g.match.candidates.map((c) => c.standardName).join(' or ')}. Confirm the full name with the pharmacist.`
                : 'is not in the drug dictionary. It will be kept as written for pharmacist review.'}
            </li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-panel">
            <tr>
              <th className={th}>Standard name</th>
              <th className={th}>Match</th>
              {sources.map((s) => <th key={s} className={th}>{SOURCE_LABEL[s]}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key}>
                <td className={td}>
                  <p className="font-medium">{g.title}</p>
                  {g.match.kind === 'matched' && <p className="text-xs text-muted">{g.match.drug.use}</p>}
                </td>
                <td className={td}><MatchTags g={g} /></td>
                {sources.map((s) => {
                  const here = g.entries.filter((e) => e.source === s)
                  const dup = g.doubleDoseSources.includes(s)
                  return (
                    <td key={s} className={td}>
                      {here.map((e) => (
                        <p key={e.id} className={dup ? 'border-l-2 border-bad pl-2 text-bad' : ''}>
                          {e.nameAsWritten} <span className={`text-xs ${dup ? '' : 'text-muted'}`}>{e.dose}</span>
                        </p>
                      ))}
                      {!here.length && <span className="text-muted">—</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 bg-panel px-4 py-3">
        <p className="text-sm text-muted">Merging keeps one line per drug, using the hospital record's dose when there is one.</p>
        <Button variant="primary" onClick={onMerge} disabled={!groups.length}>Merge into one checked list</Button>
      </footer>
    </section>
  )
}

function CheckedList({ list, stale, onReconcile }: { list: CheckedMedList; stale: boolean; onReconcile: () => void }) {
  return (
    <section aria-label="Checked med list" className="overflow-hidden rounded-md border">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-navy">Checked med list</h2>
          <p className="text-sm text-muted">{plural(list.items.length, 'medication')} · Checked by {list.checkedBy} · {formatDateTime(list.checkedAt)}</p>
        </div>
        <Tag tone={stale ? 'warn' : 'ok'}>{stale ? 'Needs review' : 'One list'}</Tag>
      </header>
      {stale && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-l-[3px] border-l-warn px-4 py-2.5 text-sm">
          <span>The source lists changed after this list was checked.</span>
          <Button onClick={onReconcile}>Reconcile again</Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-panel">
            <tr><th className={th}>Medication</th><th className={th}>Dose</th><th className={th}>Names the sources used</th><th className={th}>Note</th></tr>
          </thead>
          <tbody>
            {list.items.map((i) => (
              <tr key={i.id}>
                <td className={`${td} font-medium`}>{i.standardName ?? i.namesAsWritten[0]}</td>
                <td className={`${td} whitespace-nowrap`}>{i.dose ?? '—'}</td>
                <td className={`${td} text-muted`}>{i.namesAsWritten.join(' · ')}</td>
                <td className={td}>
                  <div className="flex flex-wrap gap-1.5">
                    {i.standardName ? <Tag tone="ok">Standard name matched</Tag> : <Tag tone="warn">No match · pharmacist review</Tag>}
                    {i.mergedDoubleDose && <Tag tone="ok">Double dose merged</Tag>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function AddMedication({ patientId }: { patientId: string }) {
  const { addMedication } = useAppStore()
  const [name, setName] = useState('')
  const [dose, setDose] = useState('')
  const match = name.trim() ? matchName(name) : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    addMedication(patientId, name, dose)
    setName('')
    setDose('')
  }

  return (
    <form onSubmit={submit} aria-label="Add a medication" className="overflow-hidden rounded-md border">
      <header className="border-b px-4 py-3">
        <h2 className="text-sm font-semibold text-navy">Add a medication</h2>
        <p className="text-sm text-muted">Type any name: brand, generic or pharmacy label.</p>
      </header>
      <div className="grid gap-3 px-4 py-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <label className="grid gap-1 text-sm font-medium">
            Name
            <input id="med-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lipitor" autoComplete="off"
              className="h-9 rounded-md border border-line-strong px-2.5 font-normal focus:border-accent focus:outline-none" />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Dose <span className="sr-only">(optional)</span>
            <input id="med-dose" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Optional"
              className="h-9 rounded-md border border-line-strong px-2.5 font-normal focus:border-accent focus:outline-none" />
          </label>
        </div>
        <p className="min-h-5 text-sm" aria-live="polite">
          {match?.kind === 'matched' && <>Matches <b className="font-semibold">{match.drug.standardName}</b> <Tag tone="ok">Standard name matched</Tag></>}
          {match?.kind === 'ambiguous' && <span className="text-warn">Could be {match.candidates.map((c) => c.standardName).join(' or ')}. Add more of the name.</span>}
          {match?.kind === 'none' && <span className="text-muted">No match in the dictionary. It will be added as written.</span>}
        </p>
        <div><Button type="submit" variant="primary" disabled={!name.trim()}>Add medication</Button></div>
      </div>
    </form>
  )
}

function Dictionary() {
  return (
    <details className="overflow-hidden rounded-md border">
      <summary className="cursor-pointer bg-panel px-4 py-2.5 text-sm font-semibold text-navy">
        Name dictionary · {DRUGS.length} drugs
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead><tr><th className={th}>Standard name</th><th className={th}>Brand</th><th className={th}>Pharmacy label</th></tr></thead>
          <tbody>
            {DRUGS.map((d) => (
              <tr key={d.standardName}>
                <td className={`${td} font-medium`}>{d.standardName}</td>
                <td className={td}>{d.brand.join(', ')}</td>
                <td className={`${td} font-mono text-[0.78rem]`}>{d.labels.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-xs text-muted">Demo reference data for name matching. It holds no drug codes.</p>
    </details>
  )
}

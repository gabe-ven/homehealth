import type { IdentifierKind, ISODate, Patient } from '../types'

/**
 * Master patient index: one CareBridge ID per person, linked to the ID each
 * organization keeps them under. All values in the demo are made up.
 */

export const IDENTIFIER_KINDS: { kind: IdentifierKind; label: string; organizationId: string }[] = [
  { kind: 'hospital_mrn', label: 'Hospital medical record number', organizationId: 'org-hospital' },
  { kind: 'home_health_id', label: 'Home health agency patient ID', organizationId: 'org-home-health' },
  { kind: 'pharmacy_id', label: 'Pharmacy patient ID', organizationId: 'org-pharmacy' },
  { kind: 'medicare', label: 'Medicare number', organizationId: 'org-insurance' },
  { kind: 'insurance_member', label: 'Insurance member ID', organizationId: 'org-insurance' },
  { kind: 'county_case', label: 'County caregiver case number', organizationId: 'org-county' },
]

export const identifierLabel = (kind: IdentifierKind) => IDENTIFIER_KINDS.find((k) => k.kind === kind)?.label ?? kind

/** Medicare is shown as a federal program, not the insurance plan. */
export const identifierOrgName = (kind: IdentifierKind, orgName: (id: string) => string) =>
  kind === 'medicare' ? 'Medicare' : orgName(IDENTIFIER_KINDS.find((k) => k.kind === kind)!.organizationId)

/** Next free CareBridge ID, e.g. CB-000126. */
export function nextCbId(patients: Patient[]): string {
  const max = patients.reduce((m, p) => Math.max(m, Number(p.cbId?.slice(3)) || 0), 122)
  return `CB-${String(max + 1).padStart(6, '0')}`
}

/** "1948-03-14" -> "Mar 14, 1948" */
export function formatDob(dob: ISODate): string {
  const [y, m, d] = dob.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)))
}

export function ageOn(dob: ISODate, today: ISODate): number {
  const [y, m, d] = dob.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}

// ---------- reading identity off a fax ----------

export interface FaxIdentity {
  /** "Jon Smith" */
  name: string | null
  /** As printed, "SMITH, JON" */
  nameAsWritten: string | null
  dob: ISODate | null
  mrn: string | null
  diagnosis: string | null
}

const title = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())

export function readFaxIdentity(text: string): FaxIdentity {
  const name = /^\s*PATIENT:\s*([A-Za-z'-]+),\s*([A-Za-z'-]+)/m.exec(text)
  const dob = /\bDOB:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text)
  const mrn = /\bMRN:\s*([A-Z0-9][A-Z0-9-]{3,})/.exec(text)
  const dx = /^\s*DX:\s*(.+)$/m.exec(text)
  return {
    name: name ? `${title(name[2])} ${title(name[1])}` : null,
    nameAsWritten: name ? `${name[1]}, ${name[2]}` : null,
    dob: dob ? `${dob[3]}-${dob[1].padStart(2, '0')}-${dob[2].padStart(2, '0')}` : null,
    mrn: mrn?.[1] ?? null,
    diagnosis: dx?.[1].trim() ?? null,
  }
}

// ---------- matching ----------

export type FieldResult = 'match' | 'similar' | 'differs' | 'missing'
export type MatchLevel = 'high' | 'review' | 'none'

export interface MatchCheck {
  field: 'name' | 'dob' | 'mrn'
  label: string
  result: FieldResult
  fax: string | null
  record: string | null
}

export interface PatientMatch {
  patient: Patient | null
  level: MatchLevel
  checks: MatchCheck[]
  /** One line, e.g. "High: name, date of birth and hospital record number match John Smith, CB-000123" */
  summary: string
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

function compareName(fax: string | null, record: string): FieldResult {
  if (!fax) return 'missing'
  const split = (n: string) => n.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter(Boolean)
  const f = split(fax), r = split(record)
  const [ff, fl] = [f[0], f[f.length - 1]], [rf, rl] = [r[0], r[r.length - 1]]
  if (ff === rf && fl === rl) return 'match'
  // Same last name and a first name one letter off or shortened (Jon / John, Bill / Billy).
  if (fl === rl && (editDistance(ff, rf) <= 1 || rf.startsWith(ff) || ff.startsWith(rf))) return 'similar'
  return 'differs'
}

const compareExact = (fax: string | null, record: string | null): FieldResult =>
  !fax || !record ? 'missing' : fax.toUpperCase() === record.toUpperCase() ? 'match' : 'differs'

const FIELD_WORDS = { name: 'name', dob: 'date of birth', mrn: 'hospital record number' } as const
const join = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function score(checks: MatchCheck[]): { level: MatchLevel; points: number } {
  const r = Object.fromEntries(checks.map((c) => [c.field, c.result])) as Record<MatchCheck['field'], FieldResult>
  const points = (r.mrn === 'match' ? 4 : 0) + (r.name === 'match' ? 2 : r.name === 'similar' ? 1 : 0) + (r.dob === 'match' ? 2 : 0)
  // A different hospital record number at the same hospital points to a different person.
  if (r.mrn === 'differs') return { level: r.name === 'match' && r.dob === 'match' ? 'review' : 'none', points }
  if ((r.mrn === 'match' && (r.name === 'match' || r.dob === 'match')) || (r.name === 'match' && r.dob === 'match')) return { level: 'high', points }
  if (r.mrn === 'match' || r.name === 'match' || r.name === 'similar') return { level: 'review', points }
  return { level: 'none', points }
}

/** Compare a fax's name, date of birth and hospital record number with every patient and return the best match. */
export function matchPatient(id: FaxIdentity, patients: Patient[]): PatientMatch {
  let best: { patient: Patient; checks: MatchCheck[]; level: MatchLevel; points: number } | null = null
  for (const p of patients) {
    const mrn = p.identifiers.find((i) => i.kind === 'hospital_mrn' && i.linked)?.value ?? null
    const checks: MatchCheck[] = [
      { field: 'name', label: 'Name', result: compareName(id.name, p.name), fax: id.nameAsWritten, record: p.name },
      { field: 'dob', label: 'Date of birth', result: compareExact(id.dob, p.dob), fax: id.dob && formatDob(id.dob), record: p.dob && formatDob(p.dob) },
      { field: 'mrn', label: 'Hospital record number', result: compareExact(id.mrn, mrn), fax: id.mrn, record: mrn },
    ]
    const s = score(checks)
    if (s.level !== 'none' && (!best || s.points > best.points)) best = { patient: p, checks, ...s }
  }

  if (!best) {
    return {
      patient: null, level: 'none', checks: [],
      summary: 'No match: no patient in CareBridge shares this name, date of birth or hospital record number.',
    }
  }

  const { patient, checks, level } = best
  const who = `${patient.name}, ${patient.cbId}`
  const words = (rs: FieldResult[]) => checks.filter((c) => rs.includes(c.result)).map((c) => FIELD_WORDS[c.field])
  if (level === 'high') return { patient, level, checks, summary: `High: ${join(words(['match']))} match ${who}` }

  const parts = [
    words(['match']).length ? `${join(words(['match']))} ${words(['match']).length > 1 ? 'match' : 'matches'}` : '',
    words(['similar']).length ? `${join(words(['similar']))} ${words(['similar']).length > 1 ? 'are' : 'is'} similar` : '',
    words(['differs']).length ? `${join(words(['differs']))} ${words(['differs']).length > 1 ? 'differ' : 'differs'}` : '',
    ...(['fax', 'record'] as const).map((side) => {
      const missing = checks.filter((c) => c.result === 'missing' && !c[side]).map((c) => FIELD_WORDS[c.field])
      return missing.length ? `${join(missing)} ${missing.length > 1 ? 'are' : 'is'} not ${side === 'fax' ? 'on the fax' : 'on file'}` : ''
    }),
  ].filter(Boolean)
  return { patient, level, checks, summary: `Possible match, needs review: ${who}. ${join(parts).replace(/^./, (c) => c.toUpperCase())}.` }
}

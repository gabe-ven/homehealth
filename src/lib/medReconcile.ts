import type { CheckedMedList, Medication, MedicationSource } from '../types'
import { DRUGS, type Drug } from './drugDictionary'

export const SOURCE_LABEL: Record<MedicationSource, string> = {
  hospital: 'Hospital record',
  discharge: 'Discharge papers',
  pharmacy: 'Pharmacy label',
  added: 'Added by concierge',
}
export const SOURCES: MedicationSource[] = ['hospital', 'discharge', 'pharmacy', 'added']

// ---------- name matching ----------

const STRENGTH = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?|iu)\b/g
const FORM = /\b(?:tab|tabs|tablet|tablets|cap|caps|capsule|capsules|oral|po|daily|nightly|once|bid|tid|qd|qhs|by mouth)\b/g

/** Lowercase, drop strength and dose form, unify punctuation. "Toprol-XL 25MG TAB" -> "toprol xl" */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(STRENGTH, ' ')
    .replace(FORM, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface Alias { drug: Drug; alias: string }
const ALIASES: Alias[] = DRUGS.flatMap((drug) =>
  [drug.standardName, ...drug.brand, ...drug.labels].map((n) => ({ drug, alias: normalizeName(n) })))

export type NameMatch =
  | { kind: 'matched'; drug: Drug }
  | { kind: 'ambiguous'; candidates: Drug[] }
  | { kind: 'none' }

const containsWords = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `)

/**
 * Match any spelling to a dictionary drug. The longest alias found as whole words wins,
 * so "metoprolol succ er" beats a shorter alias. A partial name that starts more than one
 * drug's alias ("metoprolol") is ambiguous rather than guessed.
 */
export function matchName(name: string): NameMatch {
  const n = normalizeName(name)
  if (!n) return { kind: 'none' }

  const hits = ALIASES.filter((a) => containsWords(n, a.alias)).sort((a, b) => b.alias.length - a.alias.length)
  if (hits.length) return { kind: 'matched', drug: hits[0].drug }

  if (n.length >= 4) {
    const starts = [...new Set(ALIASES.filter((a) => a.alias.startsWith(`${n} `) || a.alias.startsWith(n)).map((a) => a.drug))]
    if (starts.length === 1) return { kind: 'matched', drug: starts[0] }
    if (starts.length > 1) return { kind: 'ambiguous', candidates: starts }
  }
  return { kind: 'none' }
}

// ---------- reconciliation ----------

export interface MedGroup {
  key: string
  match: NameMatch
  /** Standard name when matched; otherwise the name as first written. */
  title: string
  entries: Medication[]
  /** Sources that list this drug more than once. */
  doubleDoseSources: MedicationSource[]
  dosesDiffer: boolean
}

/**
 * The strength of a line, e.g. "25mg". Taken from the dose, or from the name when the dose
 * has none (pharmacy labels write "METOPROLOL SUCC ER 25MG TAB" with dose "1 tab daily").
 */
function strength(med: Medication): string | null {
  const find = (text: string | null) => (text ?? '').toLowerCase().match(STRENGTH)?.[0].replace(/\s+/g, '') ?? null
  return find(med.dose) ?? find(med.nameAsWritten)
}

/** Group every line by the drug it names. Unmatched lines group by their normalized spelling. */
export function reconcile(meds: Medication[]): MedGroup[] {
  const groups = new Map<string, MedGroup>()
  for (const med of meds) {
    const match = matchName(med.nameAsWritten)
    const key = match.kind === 'matched' ? `drug:${match.drug.standardName}` : `name:${normalizeName(med.nameAsWritten)}`
    const title = match.kind === 'matched' ? match.drug.standardName : med.nameAsWritten
    const g = groups.get(key) ?? { key, match, title, entries: [], doubleDoseSources: [], dosesDiffer: false }
    g.entries.push(med)
    groups.set(key, g)
  }
  for (const g of groups.values()) {
    g.doubleDoseSources = SOURCES.filter((s) => g.entries.filter((e) => e.source === s).length > 1)
    g.dosesDiffer = new Set(g.entries.map(strength).filter(Boolean)).size > 1
  }
  // Problems first, then alphabetical.
  const rank = (g: MedGroup) => (g.doubleDoseSources.length ? 0 : g.match.kind !== 'matched' ? 1 : 2)
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
}

/** The dose to keep when merging: the hospital's if it has one, otherwise the first listed. */
export function pickDose(entries: Medication[]): string | null {
  return (entries.find((e) => e.source === 'hospital' && e.dose) ?? entries.find((e) => e.dose))?.dose ?? null
}

/** True when the source lists changed after the checked list was made. */
export function isListStale(list: CheckedMedList, meds: Medication[]): boolean {
  const listed = new Set(list.items.flatMap((i) => i.medicationIds))
  return meds.length !== listed.size || meds.some((m) => !listed.has(m.id))
}

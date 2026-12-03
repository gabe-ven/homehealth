import type { Triage } from '../types'

/**
 * Keyword triage for family messages. Urgent keywords win over routine ones.
 * Each rule lists the spellings it accepts; matching is case-insensitive and whole-word.
 */
interface Rule { keyword: string; pattern: RegExp }

export const URGENT_RULES: Rule[] = [
  { keyword: 'dizzy', pattern: /\bdizz(?:y|iness)\b/i },
  { keyword: 'fall', pattern: /\b(?:fall|falls|fell|fallen|falling)\b/i },
  { keyword: 'chest pain', pattern: /\bchest\s+(?:pain|hurts?|pressure)\b/i },
  { keyword: 'confused', pattern: /\bconfus(?:ed|ion)\b/i },
  { keyword: "can't breathe", pattern: /\b(?:can[’']?t|cannot|can not)\s+breathe\b|\bshort of breath\b/i },
]

export const ROUTINE_RULES: Rule[] = [
  { keyword: 'refill', pattern: /\brefills?\b/i },
  { keyword: 'appointment', pattern: /\bappointments?\b|\bappt\b/i },
  { keyword: 'question', pattern: /\bquestions?\b/i },
]

export interface TriageResult { triage: Triage; keywords: string[] }

export function triageMessage(body: string): TriageResult {
  const urgent = URGENT_RULES.filter((r) => r.pattern.test(body)).map((r) => r.keyword)
  if (urgent.length) return { triage: 'urgent', keywords: urgent }
  const routine = ROUTINE_RULES.filter((r) => r.pattern.test(body)).map((r) => r.keyword)
  if (routine.length) return { triage: 'routine', keywords: routine }
  return { triage: 'unsorted', keywords: [] }
}

export const TRIAGE_LABEL: Record<Triage, string> = { urgent: 'Urgent', routine: 'Routine', unsorted: 'Not sorted' }

/** Hours the concierge has to answer an urgent message. */
export const URGENT_REPLY_HOURS = 24

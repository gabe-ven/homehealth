import type { ReferralPiece } from '../types'

/**
 * Simple text parsing for a faxed referral.
 *
 * A fax is read as "LABEL: value" fields. A value continues onto following lines
 * until a blank line or the next label. Each referral piece has a list of label
 * spellings it accepts. Values like "See attached" don't count as the piece.
 */

export interface FaxProblem {
  /** Line index in the fax, or null if the problem is something absent. */
  line: number | null
  piece?: ReferralPiece
  message: string
}

export interface FaxParseResult {
  found: Partial<Record<ReferralPiece, string>>
  /** Line indexes that supplied a value. */
  usedLines: number[]
  problems: FaxProblem[]
}

const LABELS: Record<ReferralPiece, RegExp> = {
  orderedCare: /^(orders?|ordered care|services|services ordered)$/,
  homeboundReason: /^(homebound|homebound status|homebound reason|reason homebound)$/,
  checkedMedList: /^(medications?|meds|med list|medication list)$/,
  homeHelper: /^(caregiver|caregiver \/ support|support at home|home support|lives with)$/,
}

const PIECE_NAME: Record<ReferralPiece, string> = {
  orderedCare: 'ordered care',
  homeboundReason: 'homebound reason',
  checkedMedList: 'med list',
  homeHelper: 'who is home to help',
}

/** Placeholder values that mean the information isn't actually on the page. */
const NOT_A_VALUE = /^(see attached( list| page)?|attached|n\/?a|none listed|pending|to follow|tbd|-+)\.?$/i

const FIELD = /^\s*([A-Za-z][A-Za-z /]{0,30}?)\s*:\s*(.*)$/
const MISSING_PAGE = /page\s+(\d+)\s+did not transmit/i

interface Field { label: string; raw: string; value: string; lines: number[] }

const normalizeLabel = (label: string) => label.toLowerCase().replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim()
const clean = (value: string) => value.replace(/\s+/g, ' ').trim()

export function parseFax(text: string): FaxParseResult {
  const lines = text.split(/\r?\n/)
  const fields: Field[] = []
  let current: Field | null = null

  lines.forEach((line, i) => {
    const m = FIELD.exec(line)
    if (m) {
      current = { label: normalizeLabel(m[1]), raw: m[1].trim(), value: m[2], lines: [i] }
      fields.push(current)
    } else if (!line.trim()) {
      current = null
    } else if (current) {
      current.value += ` ${line.trim()}`
      current.lines.push(i)
    }
  })

  const result: FaxParseResult = { found: {}, usedLines: [], problems: [] }

  ;(Object.keys(LABELS) as ReferralPiece[]).forEach((piece) => {
    const field = fields.find((f) => LABELS[piece].test(f.label))
    if (!field) {
      result.problems.push({ line: null, piece, message: `No ${PIECE_NAME[piece]} found on the fax.` })
      return
    }
    const value = clean(field.value)
    if (!value || NOT_A_VALUE.test(value)) {
      result.problems.push({
        line: field.lines[0], piece,
        message: `${field.raw} says “${value || 'blank'}”, so there is no ${PIECE_NAME[piece]} on the fax.`,
      })
      return
    }
    result.found[piece] = value
    result.usedLines.push(...field.lines)
  })

  lines.forEach((line, i) => {
    const m = MISSING_PAGE.exec(line)
    if (m) result.problems.push({ line: i, message: `Page ${m[1]} did not transmit.` })
  })

  return result
}

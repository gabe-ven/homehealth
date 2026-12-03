import type { Referral, ReferralPiece } from '../types'

export interface PieceMeta {
  key: ReferralPiece
  label: string
  hint: string
}

/** The 4 pieces a referral needs before it can leave. Order is the form order. */
export const REFERRAL_PIECES: PieceMeta[] = [
  { key: 'orderedCare', label: 'Ordered care', hint: 'What services the doctor ordered' },
  { key: 'homeboundReason', label: "Why he can't leave home", hint: 'Homebound reason' },
  { key: 'checkedMedList', label: 'Checked med list', hint: 'Every medication, checked against the hospital record' },
  { key: 'homeHelper', label: 'Who is home to help', hint: 'Caregiver at home' },
]

export function hasPiece(referral: Referral, key: ReferralPiece): boolean {
  return !!referral.pieces[key]?.trim()
}

export function missingPieces(referral: Referral): PieceMeta[] {
  return REFERRAL_PIECES.filter((p) => !hasPiece(referral, p.key))
}

export function isReferralComplete(referral: Referral): boolean {
  return missingPieces(referral).length === 0
}

/** "Missing: checked med list, who is home to help" — the one wording used everywhere. */
export function referralMissingText(referral: Referral): string {
  const m = missingPieces(referral)
  return m.length ? `Missing: ${m.map((p) => p.label.toLowerCase()).join(', ')}` : 'Complete, ready to send'
}

/** Title of the open task that tracks an unsent referral. Kept in sync with the record. */
export function referralTaskTitle(referral: Referral): string {
  return isReferralComplete(referral) ? 'Send complete referral' : `Referral missing: ${missingPieces(referral).map((p) => p.label.toLowerCase()).join(', ')}`
}

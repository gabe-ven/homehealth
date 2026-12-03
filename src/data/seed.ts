/**
 * Demo data. Every patient, person and record here is made up.
 * John Smith is a composite patient built from Team 6's 20 interviews.
 */
import { addDays } from '../lib/date'
import { seedHistory } from '../lib/history'
import { pickDose, reconcile } from '../lib/medReconcile'
import { referralTaskTitle } from '../lib/referral'
import { triageMessage } from '../lib/triage'
import type {
  AccessLogEntry, AppState, CheckedMedList, Medication, MedicationSource, Message, Order, Organization, Patient, Referral, Task,
} from '../types'

/** The app date a fresh demo starts on. */
export const DEMO_START = '2026-12-07'
const d = (offset: number) => addDays(DEMO_START, offset)
const CONCIERGE = 'Maria Lopez'

const organizations: Organization[] = [
  { id: 'org-hospital', kind: 'hospital', name: 'Hospital', system: 'Hospital record' },
  { id: 'org-family-doctor', kind: 'family_doctor', name: 'Family doctor', system: 'Its own records system' },
  { id: 'org-pharmacy', kind: 'pharmacy', name: 'Pharmacy', system: 'Its own drug list' },
  { id: 'org-home-health', kind: 'home_health', name: 'Home health agency', system: 'Agency app' },
  { id: 'org-therapy', kind: 'therapy', name: 'Therapists', system: 'Visit app' },
  { id: 'org-equipment', kind: 'equipment_vendor', name: 'Equipment vendor', system: 'Its own order system' },
  { id: 'org-insurance', kind: 'insurance', name: 'Insurance plan', system: 'Its own approval system' },
  { id: 'org-county', kind: 'county_program', name: 'County caregiver program', system: 'Timesheet portal' },
  { id: 'org-family-john', kind: 'family', name: "John's wife", system: 'Notes on her phone' },
  { id: 'org-family-dorothy', kind: 'family', name: "Dorothy's daughter", system: 'Phone calls and texts' },
  { id: 'org-family-luis', kind: 'family', name: "Luis's son", system: 'Family group text' },
]

const shared = [
  'org-hospital', 'org-family-doctor', 'org-pharmacy', 'org-home-health', 'org-therapy',
  'org-equipment', 'org-insurance', 'org-county',
]

const patients: Patient[] = [
  {
    id: 'pt-john', name: 'John Smith', age: 78,
    condition: 'Stroke. New heart pill. Farmer.',
    dischargeDate: d(-14), caregiver: 'His wife (his only help)', conciergeName: CONCIERGE,
    organizationIds: [...shared, 'org-family-john'],
  },
  {
    id: 'pt-dorothy', name: 'Dorothy Hayes', age: 81,
    condition: 'Heart failure. Lives alone.',
    dischargeDate: d(-3), caregiver: 'Her daughter, by phone', conciergeName: CONCIERGE,
    organizationIds: [...shared, 'org-family-dorothy'],
  },
  {
    id: 'pt-luis', name: 'Luis Ortega', age: 69,
    condition: 'Foot wound. Diabetes.',
    dischargeDate: d(-9), caregiver: 'His son, on weekends', conciergeName: CONCIERGE,
    organizationIds: [...shared, 'org-family-luis'],
  },
]

type TaskSeed = [id: string, patientId: string, title: string, organizationId: string, owner: string, dueOffset: number, createdOffset: number, relatedId?: string, completedOffset?: number]
const taskSeeds: TaskSeed[] = [
  // John Smith
  ['t-01', 'pt-john', 'Family doctor signature for wheelchair', 'org-family-doctor', "Doctor's office staff", -6, -12, 'os-2'],
  ['t-02', 'pt-john', 'Referral missing med list', 'org-hospital', 'Hospital case manager', -1, -14, 'ref-john'],
  ['t-03', 'pt-john', 'Reconcile heart pill names (possible double dose)', 'org-pharmacy', 'Pharmacist', 1, -9, 'medlist-pt-john'],
  ['t-04', 'pt-john', 'Call wife back about dizziness', 'org-family-john', CONCIERGE, 1, 0, 'msg-5'],
  ['t-05', 'pt-john', 'Insurance approval for fitted wheelchair', 'org-insurance', 'Plan reviewer', 5, -12, 'os-3'],
  ['t-06', 'pt-john', 'Confirm physical therapy visit schedule', 'org-therapy', 'Physical therapist', 4, -2],
  // Dorothy Hayes
  ['t-07', 'pt-dorothy', 'Schedule first home health visit', 'org-home-health', 'Intake coordinator', -1, -3],
  ['t-08', 'pt-dorothy', 'Send discharge summary to family doctor', 'org-hospital', 'Hospital case manager', 2, -3],
  ['t-09', 'pt-dorothy', 'Set up caregiver hours', 'org-county', 'County caseworker', 7, -2],
  // Luis Ortega
  ['t-10', 'pt-luis', 'Insurance approval for wound care visits', 'org-insurance', 'Plan reviewer', -3, -9],
  ['t-11', 'pt-luis', 'Deliver wound care supplies', 'org-equipment', 'Vendor coordinator', 2, -6],
  ['t-12', 'pt-luis', 'Teach son the dressing change', 'org-home-health', 'Home health RN', 5, -4],
  // Already closed: history for the Metrics page.
  ['t-h1', 'pt-john', 'Confirm discharge medications with pharmacy', 'org-pharmacy', 'Pharmacist', -11, -12, undefined, -11],
  ['t-h2', 'pt-dorothy', 'Confirm agency accepted referral', 'org-home-health', 'Intake coordinator', -1, -2, undefined, -1],
  ['t-h3', 'pt-luis', 'Send referral to home health agency', 'org-hospital', 'Hospital case manager', -7, -9, undefined, -8],
  ['t-h4', 'pt-luis', 'Resend referral with med list', 'org-hospital', 'Hospital case manager', -6, -8, undefined, -4],
  ['t-h5', 'pt-john', 'Confirm discharge plan with his wife', 'org-family-john', CONCIERGE, -7, -9, undefined, -7],
  ['t-h6', 'pt-luis', 'Verify insurance plan coverage', 'org-insurance', 'Plan reviewer', -8, -10, undefined, -5],
  ['t-h7', 'pt-dorothy', 'Request discharge summary', 'org-hospital', 'Hospital case manager', -7, -8, undefined, -7],
  ['t-h8', 'pt-luis', 'Schedule wound care start date', 'org-home-health', 'Intake coordinator', -6, -8, undefined, -6],
  ['t-h9', 'pt-john', 'Fax wheelchair order to family doctor', 'org-home-health', 'Home health RN', -5, -6, undefined, -5],
  ['t-h10', 'pt-dorothy', 'Confirm pharmacy home delivery', 'org-pharmacy', 'Pharmacist', -4, -6, undefined, -5],
  ['t-h11', 'pt-john', 'Collect home safety checklist', 'org-therapy', 'Physical therapist', -4, -5, undefined, -4],
  ['t-h12', 'pt-luis', 'Order dressing supplies', 'org-equipment', 'Vendor coordinator', -6, -8, undefined, -3],
  ['t-h13', 'pt-dorothy', 'Book first nurse visit window', 'org-home-health', 'Intake coordinator', -5, -6, undefined, -3],
  ['t-h14', 'pt-john', 'Confirm physical therapy start date', 'org-therapy', 'Physical therapist', -3, -4, undefined, -3],
  ['t-h15', 'pt-dorothy', 'Confirm county caregiver intake call', 'org-county', 'County caseworker', -3, -5, undefined, -3],
  ['t-h16', 'pt-luis', 'Send wound photos to family doctor', 'org-family-doctor', "Doctor's office staff", -4, -6, undefined, -2],
  ['t-h17', 'pt-dorothy', 'Set up pill organizer with her daughter', 'org-family-dorothy', CONCIERGE, -1, -2, undefined, -1],
  ['t-h18', 'pt-john', 'Confirm wheelchair measurements', 'org-equipment', 'Vendor coordinator', -1, -4, undefined, -1],
  // Older closed work (before the 8-day chart window) so partner scorecards have a track record.
  ['t-p1', 'pt-john', 'Sign home health orders', 'org-family-doctor', "Doctor's office staff", -12, -14, undefined, -8],
  ['t-p2', 'pt-john', 'Review discharge summary', 'org-family-doctor', "Doctor's office staff", -11, -13, undefined, -9],
  ['t-p3', 'pt-john', 'Sign therapy plan of care', 'org-family-doctor', "Doctor's office staff", -10, -12, undefined, -10],
  ['t-p4', 'pt-john', 'Approve home health visits', 'org-insurance', 'Plan reviewer', -10, -13, undefined, -9],
  ['t-p5', 'pt-john', 'Approve physical therapy visits', 'org-insurance', 'Plan reviewer', -8, -12, undefined, -8],
  ['t-p6', 'pt-john', 'Send discharge med list to pharmacy', 'org-hospital', 'Hospital case manager', -13, -14, undefined, -13],
  ['t-p7', 'pt-john', 'Fill new heart pill prescription', 'org-pharmacy', 'Pharmacist', -13, -14, undefined, -12],
  ['t-p8', 'pt-john', 'Accept referral and assign nurse', 'org-home-health', 'Intake coordinator', -12, -13, undefined, -12],
  ['t-p9', 'pt-john', 'Deliver shower chair', 'org-equipment', 'Vendor coordinator', -9, -12, undefined, -9],
  ['t-p10', 'pt-john', 'Physical therapy evaluation', 'org-therapy', 'Physical therapist', -10, -12, undefined, -10],
  // Luis's med list is waiting on the pharmacist (not overdue).
  ['t-13', 'pt-luis', 'Reconcile med list', 'org-pharmacy', 'Pharmacist', 2, -1, 'medlist-pt-luis'],
]
const tasks: Task[] = taskSeeds.map(([id, patientId, title, organizationId, owner, due, created, relatedId, completed]) => ({
  id, patientId, title, organizationId, owner, dueDate: d(due), createdDate: d(created),
  completedDate: completed === undefined ? null : d(completed),
  ...(relatedId ? { relatedId } : {}),
}))
// Urgent family message: reply within 24 hours of 7:58 AM today.
tasks.find((t) => t.id === 't-04')!.dueAt = `${d(1)}T07:58`

const referrals: Referral[] = [
  {
    id: 'ref-john', patientId: 'pt-john', fromOrganizationId: 'org-hospital', toOrganizationId: 'org-home-health',
    createdDate: d(-14), sentAt: null,
    // Missing the med list and who is home to help. "Import faxed referral" fills the caregiver line.
    pieces: {
      orderedCare: 'Skilled nursing visits and physical therapy at home.',
      homeboundReason: 'Weakness after stroke; needs help to walk; no wheelchair yet.',
      checkedMedList: null,
      homeHelper: null,
    },
    faxText: null,
    importedPieces: [],
    firstSentComplete: null,
  },
  {
    id: 'ref-dorothy', patientId: 'pt-dorothy', fromOrganizationId: 'org-hospital', toOrganizationId: 'org-home-health',
    createdDate: d(-3), sentAt: `${d(-2)}T11:30`, faxText: null, importedPieces: [], firstSentComplete: true,
    pieces: {
      orderedCare: 'Skilled nursing visits for heart failure: weight and symptom checks.',
      homeboundReason: 'Short of breath walking more than a few steps.',
      checkedMedList: 'Furosemide 40 mg daily; Metoprolol tartrate 25 mg twice daily. Checked against the hospital record.',
      homeHelper: 'Lives alone. Her daughter checks in by phone daily.',
    },
  },
  {
    // Sent by fax before CareBridge without a med list, so it was returned once.
    id: 'ref-luis', patientId: 'pt-luis', fromOrganizationId: 'org-hospital', toOrganizationId: 'org-home-health',
    createdDate: d(-9), sentAt: `${d(-4)}T16:10`, faxText: null, importedPieces: [], firstSentComplete: false,
    pieces: {
      orderedCare: 'Wound care visits three times a week.',
      homeboundReason: 'Cannot put weight on the left foot.',
      checkedMedList: 'Metformin 500 mg twice daily. Checked against the hospital record.',
      homeHelper: 'His son, on weekends.',
    },
  },
]

// The referral task's title always names what the record is missing.
tasks.find((t) => t.id === 't-02')!.title = referralTaskTitle(referrals[0])

const faxDate = (() => {
  const [y, m, day] = d(-14).split('-')
  return `${m}/${day}/${y}`
})()

/** Sample faxes, keyed by referral id. Made up. The med list page never came through. */
export const SAMPLE_FAXES: Record<string, string> = {
  'ref-john': `FAX TRANSMISSION                                   PAGE 1 OF 2
TO: Home Health Agency, Intake
FROM: Hospital Case Management
DATE: ${faxDate}  14:40

HOME HEALTH REFERRAL

PATIENT: SMITH, JOHN          AGE: 78
DX: Stroke

ORDERS: Skilled nursing visits and physical therapy at home.
Evaluate for fitted wheelchair.

HOMEBOUND STATUS: Unable to leave home without the help of
another person. Weakness after stroke; needs help to walk;
no wheelchair yet.

MEDICATIONS: See attached list.

CAREGIVER / SUPPORT: Wife at home. She is his only help.

PHYSICIAN SIGNATURE: [illegible]

--- PAGE 2 DID NOT TRANSMIT ---`,
}

type MedSeed = [source: MedicationSource, nameAsWritten: string, dose: string | null]
const medSeeds: Record<string, MedSeed[]> = {
  // John's discharge papers list his heart pill twice: once by brand, once by generic name.
  'pt-john': [
    ['hospital', 'metoprolol succinate ER', '25 mg daily'],
    ['hospital', 'atorvastatin', '40 mg nightly'],
    ['hospital', 'clopidogrel', '75 mg daily'],
    ['hospital', 'lisinopril', '10 mg daily'],
    ['discharge', 'Toprol XL', '25 mg daily'],
    ['discharge', 'Metoprolol Succinate ER', '25 mg daily'],
    ['discharge', 'Lipitor', '40 mg nightly'],
    ['discharge', 'Plavix', '75 mg daily'],
    ['discharge', 'Zestril', '10 mg daily'],
    ['pharmacy', 'METOPROLOL SUCC ER 25MG TAB', '1 tab daily'],
    ['pharmacy', 'ATORVASTATIN CALCIUM 40MG TAB', '1 tab nightly'],
    ['pharmacy', 'CLOPIDOGREL 75MG TAB', '1 tab daily'],
    ['pharmacy', 'LISINOPRIL 10MG TAB', '1 tab daily'],
  ],
  'pt-dorothy': [
    ['hospital', 'furosemide', '40 mg daily'],
    ['hospital', 'metoprolol tartrate', '25 mg twice daily'],
    ['discharge', 'Lasix', '40 mg daily'],
    ['discharge', 'Lopressor', '25 mg twice daily'],
    ['pharmacy', 'FUROSEMIDE 40MG TAB', '1 tab daily'],
    ['pharmacy', 'METOPROLOL TART 25MG TAB', '1 tab twice daily'],
  ],
  'pt-luis': [
    ['hospital', 'metformin', '500 mg twice daily'],
    ['discharge', 'Glucophage', '500 mg twice daily'],
    ['pharmacy', 'METFORMIN HCL 500MG TAB', '1 tab twice daily'],
  ],
}
const medications: Medication[] = Object.entries(medSeeds).flatMap(([patientId, list]) =>
  list.map(([source, nameAsWritten, dose], i) => ({
    id: `med-${patientId.slice(3)}-${i + 1}`, patientId, source, nameAsWritten, dose,
    addedDate: patients.find((p) => p.id === patientId)!.dischargeDate,
  })))

// Due dates: Nov 26 order + 2 days (agency) + 3 (doctor) + 11 (insurance) + 30 (vendor).
// The doctor's signature was due Dec 1, so it starts 6 days overdue.
// Dorothy's med list was already reconciled and checked.
const dorothyMeds = medications.filter((m) => m.patientId === 'pt-dorothy')
const medLists: CheckedMedList[] = [{
  patientId: 'pt-dorothy', checkedAt: `${d(-2)}T15:00`, checkedBy: `${CONCIERGE} (Concierge)`,
  items: reconcile(dorothyMeds).map((g, i) => ({
    id: `cm-dorothy-${i + 1}`, standardName: g.match.kind === 'matched' ? g.match.drug.standardName : null, dose: pickDose(g.entries),
    namesAsWritten: [...new Set(g.entries.map((e) => e.nameAsWritten))], medicationIds: g.entries.map((e) => e.id), mergedDoubleDose: false,
  })),
}]

const orders: Order[] = [
  {
    id: 'ord-john-wheelchair', patientId: 'pt-john', item: 'Fitted wheelchair', orderDate: d(-11),
    steps: [
      { id: 'os-1', organizationId: 'org-home-health', label: 'Assessment and order', owner: 'Home health RN', allowedDays: 2, status: 'done', startedDate: d(-11), completedDate: d(-10), escalatedAt: null },
      { id: 'os-2', organizationId: 'org-family-doctor', label: 'Signature on order', owner: "Doctor's office staff", allowedDays: 3, status: 'in_progress', startedDate: d(-10), completedDate: null, escalatedAt: null },
      { id: 'os-3', organizationId: 'org-insurance', label: 'Approval', owner: 'Plan reviewer', allowedDays: 11, status: 'not_started', startedDate: null, completedDate: null, escalatedAt: null },
      { id: 'os-4', organizationId: 'org-equipment', label: 'Fit and deliver', owner: 'Vendor coordinator', allowedDays: 30, status: 'not_started', startedDate: null, completedDate: null, escalatedAt: null },
    ],
    events: [
      { at: `${d(-11)}T10:05`, text: 'Order started by Home health agency.' },
      { at: `${d(-10)}T15:30`, text: 'Assessment complete. Sent to Family doctor for signature.' },
    ],
  },
]

type MsgSeed = [id: string, patientId: string, from: 'family' | 'concierge', author: string, body: string, sentAt: string, answeredAt?: string, replyTo?: string[]]
const msgSeeds: MsgSeed[] = [
  ['msg-1', 'pt-john', 'family', "John's wife", "Pharmacy says his refill isn't ready until Friday. Is that okay?", `${d(-6)}T18:20`, `${d(-6)}T19:05`],
  ['msg-2', 'pt-john', 'concierge', CONCIERGE, 'I called the pharmacy. The refill will be ready tomorrow morning.', `${d(-6)}T19:05`, undefined, ['msg-1']],
  ['msg-3', 'pt-john', 'family', "John's wife", 'Question: is his therapy appointment still on Thursday?', `${d(-3)}T09:40`, `${d(-3)}T10:22`],
  ['msg-4', 'pt-john', 'concierge', CONCIERGE, 'Yes. The physical therapist will come Thursday at 10 AM.', `${d(-3)}T10:22`, undefined, ['msg-3']],
  // Unanswered urgent message: drives task t-04.
  ['msg-5', 'pt-john', 'family', "John's wife", 'He seems dizzy since this morning.', `${d(0)}T07:58`],
  // Answered after more than 24 hours: a miss on the 24-hour metric.
  ['msg-7', 'pt-john', 'family', "John's wife", 'Question: when does his physical therapy start?', `${d(-5)}T21:30`, `${d(-4)}T23:45`],
  ['msg-8', 'pt-john', 'concierge', CONCIERGE, 'Sorry for the wait. Physical therapy starts Thursday at 10 AM.', `${d(-4)}T23:45`, undefined, ['msg-7']],
  ['msg-6', 'pt-dorothy', 'family', "Dorothy's daughter", 'Question about her appointment next week. Who is driving her?', `${d(-1)}T20:10`],
]
const messages: Message[] = msgSeeds.map(([id, patientId, from, author, body, sentAt, answeredAt, replyTo]) => {
  const t = from === 'family' ? triageMessage(body) : null
  return {
    id, patientId, direction: from === 'family' ? 'from_family' : 'to_family', author, body, sentAt,
    triage: t?.triage ?? null, keywords: t?.keywords ?? [], answeredAt: answeredAt ?? null, replyToIds: replyTo ?? [],
  }
})

type LogSeed = [id: string, patientId: string, at: string, actor: string, action: string, reason: string]
const logSeeds: LogSeed[] = [
  ['log-1', 'pt-john', `${d(-14)}T14:40`, 'Hospital case manager', 'Created referral', 'Hospital discharge'],
  ['log-2', 'pt-luis', `${d(-9)}T10:15`, 'Hospital case manager', 'Faxed referral to home health agency', 'Hospital discharge'],
  ['log-3', 'pt-luis', `${d(-4)}T16:10`, 'Hospital case manager', 'Resent referral with med list', 'Returned by agency'],
  ['log-4', 'pt-dorothy', `${d(-2)}T11:30`, CONCIERGE + ' (Concierge)', 'Sent complete referral to Home health agency', 'All 4 required pieces complete'],
  ['log-5', 'pt-john', `${d(-2)}T09:15`, 'Pharmacist', 'Viewed med list', 'Refill check'],
  ['log-6', 'pt-john', `${d(-1)}T16:20`, 'Physical therapist', 'Viewed home safety notes', 'Visit preparation'],
  ['log-7', 'pt-john', `${d(0)}T07:58`, 'CareBridge triage', 'Tagged family message as urgent (dizzy)', '24-hour reply task added to Today'],
]
// Oldest first: the hash chain follows the order entries were recorded. Sealed (hashed) on first load.
const accessLog: AccessLogEntry[] = logSeeds.map(([id, patientId, at, actor, action, reason]) => ({
  id, patientId, at, actor, action, reason, kind: action.startsWith('Viewed') ? 'view' : 'change', prevHash: null, hash: null,
}))

export function createSeedState(): AppState {
  // structuredClone so a reset never shares objects with the previous state.
  const state: AppState = structuredClone({
    version: 10,
    today: DEMO_START,
    organizations, patients, tasks, referrals, medications, medLists, orders, messages, accessLog,
    history: [], seenNotifications: [],
  })
  // The week before the demo starts, rebuilt from the seed data so the charts open with history.
  state.history = seedHistory(state)
  return state
}

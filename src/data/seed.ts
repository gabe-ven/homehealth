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
  InfoRequest, AccessLogEntry, AppState, ApprovalRequest, CareAccess, CheckedMedList, IdentifierKind, InboundFax, Medication, MedicationSource, Message,
  Order, Organization, Patient, PatientIdentifier, Referral, Task, Visit,
} from '../types'

/** The app date a fresh demo starts on. */
export const DEMO_START = '2026-12-07'
const d = (offset: number) => addDays(DEMO_START, offset)
const CONCIERGE = 'Maria Lopez'
/** A second concierge with his own caseload: Maria never sees his patient unless she uses emergency access. */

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
  { id: 'org-family-harold', kind: 'family', name: "Harold's wife", system: 'Phone calls' },
  { id: 'org-family-luis', kind: 'family', name: "Luis's son", system: 'Family group text' },
]

const shared = [
  'org-hospital', 'org-family-doctor', 'org-pharmacy', 'org-home-health', 'org-therapy',
  'org-equipment', 'org-insurance', 'org-county',
]

/** Made-up IDs in each organization's format. The Medicare numbers follow the public sample format, not real people. */
const ids = (values: Record<IdentifierKind, string>): PatientIdentifier[] =>
  (Object.entries(values) as [IdentifierKind, string][]).map(([kind, value]) => ({ kind, value, linked: true }))

const patients: Patient[] = [
  {
    id: 'pt-john', name: 'John Smith', age: 78,
    condition: 'Stroke. New heart pill. Farmer.',
    dischargeDate: d(-14), caregiver: 'His wife (his only help)', conciergeName: CONCIERGE,
    photo: '/patients/john-smith.jpg',
    organizationIds: [...shared, 'org-family-john'],
    cbId: 'CB-000123', dob: '1948-03-14',
    address: '4418 County Road 31, Fairbrook, CA 95999', familyConsent: true,
    care: {
      dischargeUnit: '4 West, Stroke unit', attending: 'Dr. Helen Park', allergies: 'None known',
      prescriber: 'Dr. Alan Brooks, Brooks Family Medicine', plan: { name: 'Golden Valley Health Plan', coverage: 'Medicare Advantage HMO' },
      deliveryContact: { name: 'Ellen Smith (his wife)', phone: '(555) 010-0190' }, firstVisitAt: `${d(-12)}T14:00`,
    },
    identifiers: ids({
      hospital_mrn: 'H-4471920', home_health_id: 'HHA-20931', pharmacy_id: 'RX-558214',
      medicare: '1EG4-TE5-MK73', insurance_member: 'PLN-88310427', county_case: 'CC-2026-0417',
    }),
  },
  {
    id: 'pt-dorothy', name: 'Dorothy Hayes', age: 81,
    condition: 'Heart failure. Lives alone.',
    dischargeDate: d(-3), caregiver: 'Her daughter, by phone', conciergeName: CONCIERGE,
    organizationIds: [...shared, 'org-family-dorothy'],
    cbId: 'CB-000124', dob: '1945-06-02',
    address: '72 Larkspur Lane, Apt 3, Fairbrook, CA 95999', familyConsent: true,
    care: {
      dischargeUnit: '3 East, Cardiac step-down', attending: 'Dr. Raj Menon', allergies: 'Penicillin (rash)',
      prescriber: 'Dr. Alan Brooks, Brooks Family Medicine', plan: { name: 'Golden Valley Health Plan', coverage: 'Medicare Advantage HMO' },
      deliveryContact: { name: 'Carol Hayes (her daughter)', phone: '(555) 010-0191' }, firstVisitAt: null,
    },
    identifiers: ids({
      hospital_mrn: 'H-4502276', home_health_id: 'HHA-20977', pharmacy_id: 'RX-561390',
      medicare: '3CX9-HN2-RW58', insurance_member: 'PLN-88342119', county_case: 'CC-2026-0452',
    }),
  },
  {
    id: 'pt-luis', name: 'Luis Ortega', age: 69,
    condition: 'Foot wound. Diabetes.',
    dischargeDate: d(-9), caregiver: 'His son, on weekends', conciergeName: CONCIERGE,
    organizationIds: [...shared, 'org-family-luis'],
    cbId: 'CB-000125', dob: '1957-09-21',
    address: '1906 Mill Street, Fairbrook, CA 95999', familyConsent: false,
    care: {
      dischargeUnit: '5 South, Surgical', attending: 'Dr. Mark Ellison', allergies: 'Sulfa drugs (hives)',
      prescriber: 'Dr. Alan Brooks, Brooks Family Medicine', plan: { name: 'Golden Valley Health Plan', coverage: 'Medi-Cal managed care' },
      deliveryContact: { name: 'Marco Ortega (his son, weekends)', phone: '(555) 010-0192' }, firstVisitAt: `${d(-7)}T11:00`,
    },
    identifiers: ids({
      hospital_mrn: 'H-4389041', home_health_id: 'HHA-20874', pharmacy_id: 'RX-549907',
      medicare: '5DK2-AF7-JT14', insurance_member: 'PLN-88297654', county_case: 'CC-2026-0388',
    }),
  },
  {
    // Not assigned to a concierge yet: outside Maria's caseload, so it opens only with emergency access.
    id: 'pt-harold', name: 'Harold Bennett', age: 81,
    condition: 'Hip fracture, repaired. Lives with his wife.',
    dischargeDate: d(-5), caregiver: 'His wife, every day', conciergeName: 'CareBridge intake',
    organizationIds: [...shared, 'org-family-harold'],
    cbId: 'CB-000126', dob: '1945-11-02',
    address: '27 Orchard Court, Fairbrook, CA 95999', familyConsent: true,
    care: {
      dischargeUnit: '3 North, Orthopedics', attending: 'Dr. Lena Ortiz', allergies: 'Penicillin (rash)',
      prescriber: 'Dr. Alan Brooks, Brooks Family Medicine', plan: { name: 'Golden Valley Health Plan', coverage: 'Medicare Advantage HMO' },
      deliveryContact: { name: 'June Bennett (his wife)', phone: '(555) 010-0193' }, firstVisitAt: `${d(-3)}T10:30`,
    },
    identifiers: ids({
      hospital_mrn: 'H-4502718', home_health_id: 'HHA-21016', pharmacy_id: 'RX-561330',
      medicare: '7FN3-KR2-WQ58', insurance_member: 'PLN-88342190', county_case: 'CC-2026-0452',
    }),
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
  // Due 48 hours after discharge. The nurse's "Mark first visit complete" closes it.
  ['t-07', 'pt-dorothy', 'First home health visit (due 48 hours after discharge)', 'org-home-health', 'Home health RN', -1, -3, 'firstvisit-pt-dorothy'],
  ['t-08', 'pt-dorothy', 'Send discharge summary to family doctor', 'org-hospital', 'Hospital case manager', 2, -3],
  ['t-09', 'pt-dorothy', 'Set up caregiver hours', 'org-county', 'County caseworker', 7, -2],
  // Luis Ortega
  ['t-10', 'pt-luis', 'Insurance approval for wound care visits', 'org-insurance', 'Plan reviewer', -3, -9],
  ['t-11', 'pt-luis', 'Deliver wound care supplies', 'org-equipment', 'Vendor coordinator', 2, -6, 'os-l2'],
  ['t-12', 'pt-luis', 'Teach son the dressing change', 'org-home-health', 'Home health RN', 5, -4],
  // Harold Bennett (unassigned)
  ['t-15', 'pt-harold', 'Physical therapy evaluation at home', 'org-therapy', 'Physical therapist', -1, -4],
  // The agency asked the hospital a question (info request ir-luis-1, task t-17), due 1 business day after it was asked.
  ['t-17', 'pt-luis', 'Answer Sunrise Home Health: wound care orders', 'org-hospital', 'Hospital case manager', 0, -1, 'ir-luis-1'],
  // Closed when John's wife confirms she'll be home for the nurse visit (v-1).
  ['t-14', 'pt-john', "Confirm someone is home for tomorrow's nurse visit", 'org-family-john', CONCIERGE, 1, 0, 'home-v-1'],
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

const faxDate = (offset: number) => {
  const [y, m, day] = d(offset).split('-')
  return `${m}/${day}/${y}`
}

/**
 * The intake fax inbox. Made up. Each fax is matched to a patient before it fills a referral.
 * Fax 1 is John Smith's referral (the med list page never came through).
 * Fax 2 is for a "Jon Smith" with a different date of birth and no record number: a possible match that needs review.
 */
const faxInbox: InboundFax[] = [
  {
    id: 'fax-1', receivedAt: `${d(-14)}T14:40`, status: 'new', patientId: null,
    text: `FAX TRANSMISSION                                   PAGE 1 OF 2
TO: Home Health Agency, Intake
FROM: Hospital Case Management
DATE: ${faxDate(-14)}  14:40

HOME HEALTH REFERRAL

PATIENT: SMITH, JOHN          AGE: 78
DOB: 03/14/1948               MRN: H-4471920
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
  },
  {
    id: 'fax-2', receivedAt: `${d(-1)}T09:12`, status: 'new', patientId: null,
    text: `FAX TRANSMISSION                                   PAGE 1 OF 1
TO: Home Health Agency, Intake
FROM: Hospital Case Management
DATE: ${faxDate(-1)}  09:12

HOME HEALTH REFERRAL

PATIENT: SMITH, JON           AGE: 77
DOB: 03/14/1949
DX: Hip fracture

ORDERS: Physical therapy at home three times a week.

HOMEBOUND STATUS: Cannot walk outside or climb stairs
without help after hip surgery.

MEDICATIONS: Apixaban 2.5 mg twice daily; acetaminophen
500 mg every 6 hours as needed.

CAREGIVER / SUPPORT: Lives with his sister.

PHYSICIAN SIGNATURE: [illegible]`,
  },
]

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
    detail: {
      what: 'Fitted manual wheelchair with pressure-relief seat cushion',
      reason: 'PT assessment: needs help to walk after stroke; homebound',
      notes: [
        { text: 'Seating and mobility assessment: 18-inch seat, pressure-relief cushion, swing-away footrests.', from: 'Home health RN', date: d(-10) },
        { text: 'Walks about 10 feet with one person helping. High fall risk. Cannot leave home without help.', from: 'Physical therapist', date: d(-11) },
      ],
    },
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
  {
    // Luis's dressing supplies: ordered by the agency, now with the vendor (task t-11 tracks delivery).
    id: 'ord-luis-supplies', patientId: 'pt-luis', item: 'Wound care supplies', orderDate: d(-6),
    detail: {
      what: 'Foam dressings, saline and gauze: 4-week supply',
      reason: 'Foot wound care three times a week',
      notes: [{ text: 'Dressing changed every other day; son taught on weekends.', from: 'Home health RN', date: d(-6) }],
    },
    steps: [
      { id: 'os-l1', organizationId: 'org-home-health', label: 'Order supplies', owner: 'Home health RN', allowedDays: 1, status: 'done', startedDate: d(-6), completedDate: d(-6), escalatedAt: null },
      { id: 'os-l2', organizationId: 'org-equipment', label: 'Deliver to home', owner: 'Vendor coordinator', allowedDays: 7, status: 'in_progress', startedDate: d(-6), completedDate: null, escalatedAt: null, vendorStatus: 'Fitting scheduled', vendorDates: { Ordered: d(-6), 'Fitting scheduled': d(-4) } },
    ],
    events: [
      { at: `${d(-6)}T11:20`, text: 'Supplies ordered by Home health agency. Sent to Equipment vendor.' },
    ],
  },
]

/** Approval requests waiting on the insurance plan. Documents are made up. */
const approvals: ApprovalRequest[] = [
  {
    id: 'apr-john-wheelchair', patientId: 'pt-john', item: 'Fitted wheelchair', requestedBy: 'Home health agency', requestedDate: d(-10),
    orderStepId: 'os-3', urgency: 'standard', status: 'pending', decidedAt: null, decidedBy: null, reason: null,
    documents: [
      { name: 'Seating and mobility assessment', from: 'Home health RN', date: d(-10) },
      { name: 'Physical therapy note: needs help to walk', from: 'Physical therapist', date: d(-11) },
      // Arrives when the family doctor signs (order step os-2).
      { name: 'Signed wheelchair order', from: 'Family doctor', date: d(-10), requiresStepId: 'os-2' },
    ],
  },
  {
    id: 'apr-luis-wound', patientId: 'pt-luis', item: 'Wound care visits, 3 a week for 4 weeks', requestedBy: 'Home health agency', requestedDate: d(-9),
    taskId: 't-10', urgency: 'standard', status: 'pending', decidedAt: null, decidedBy: null, reason: null,
    documents: [
      { name: 'Wound photos and measurements', from: 'Home health RN', date: d(-8) },
      { name: 'Home health plan of care', from: 'Home health agency', date: d(-9) },
      { name: 'Discharge summary', from: 'Hospital', date: d(-9) },
    ],
  },
]

/** Questions between organizations. The agency's question to the hospital is still open (task t-13). */
const infoRequests: InfoRequest[] = [{
  id: 'ir-luis-1', patientId: 'pt-luis', fromOrganizationId: 'org-home-health', toOrganizationId: 'org-hospital',
  askedBy: 'Priya Nair, RN (Sunrise Home Health)', askedAt: `${d(-1)}T16:40`, items: ['Wound care orders'],
  note: 'Discharge papers say "wound care" only. Which dressing, and how often?', taskId: 't-17',
  answer: null, answeredBy: null, answeredAt: null,
}]

/** Upcoming visits, shown to the family. Made up. */
const visits: Visit[] = [
  { id: 'v-1', patientId: 'pt-john', at: `${d(1)}T13:00`, organizationId: 'org-home-health', who: 'Priya Nair, RN', what: 'Nurse visit: blood pressure and med check' },
  { id: 'v-2', patientId: 'pt-john', at: `${d(3)}T10:00`, organizationId: 'org-therapy', who: 'Sam Okafor, PT', what: 'Physical therapy at home' },
  { id: 'v-3', patientId: 'pt-john', at: `${d(8)}T09:30`, organizationId: 'org-family-doctor', who: 'Dr. Alan Brooks', what: 'Follow-up appointment at the clinic' },
  { id: 'v-4', patientId: 'pt-dorothy', at: `${d(1)}T10:00`, organizationId: 'org-home-health', who: 'Priya Nair, RN', what: 'First nurse visit', first: true },
  { id: 'v-5', patientId: 'pt-luis', at: `${d(1)}T15:00`, organizationId: 'org-home-health', who: 'Priya Nair, RN', what: 'Wound care visit' },
  { id: 'v-6', patientId: 'pt-luis', at: `${d(3)}T15:00`, organizationId: 'org-home-health', who: 'Priya Nair, RN', what: 'Wound care visit' },
]

/** Who to call at each organization. Made-up people and numbers. */
export const CARE_TEAM_CONTACTS: Record<string, { person: string; phone: string }> = {
  'org-hospital': { person: 'Dana Whitfield, case manager', phone: '(555) 010-0141' },
  'org-family-doctor': { person: 'Dr. Alan Brooks', phone: '(555) 010-0152' },
  'org-pharmacy': { person: 'Kevin Tran, PharmD', phone: '(555) 010-0163' },
  'org-home-health': { person: 'Priya Nair, RN', phone: '(555) 010-0174' },
  'org-therapy': { person: 'Sam Okafor, PT', phone: '(555) 010-0185' },
  'org-equipment': { person: 'Rosa Medina', phone: '(555) 010-0196' },
  'org-insurance': { person: 'Grace Kim, plan reviewer', phone: '(555) 010-0107' },
  'org-county': { person: 'Terry Lund, caseworker', phone: '(555) 010-0118' },
}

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

/**
 * Who is on each patient's care team today. Dorothy has no equipment, so the vendor can't open her record.
 * Family access is on for every family; it still needs the patient's consent (Luis's isn't on file).
 */
/** On every patient's care team from discharge. Equipment, therapy and the county program join when they have work. */
const CORE_TEAM: Organization['kind'][] = ['hospital', 'family_doctor', 'pharmacy', 'home_health', 'insurance', 'family']

function careAccess(): CareAccess[] {
  return patients.flatMap((p) => p.organizationIds.map((orgId) => {
    const org = organizations.find((o) => o.id === orgId)!
    const hasWork = tasks.some((t) => t.patientId === p.id && t.organizationId === orgId)
      || orders.some((o) => o.patientId === p.id && o.steps.some((s) => s.organizationId === orgId))
    const active = CORE_TEAM.includes(org.kind) || hasWork
    const at = `${p.dischargeDate}T09:00`
    return { patientId: p.id, organizationId: orgId, active, changedAt: at, since: active ? at : null, endedAt: null, note: active ? 'On the care team since discharge' : 'Not on the care team' }
  }))
}

export function createSeedState(): AppState {
  // structuredClone so a reset never shares objects with the previous state.
  const state: AppState = structuredClone({
    version: 18,
    today: DEMO_START,
    organizations, patients, tasks, referrals, medications, medLists, orders, messages, accessLog, faxInbox,
    history: [], seenNotifications: [],
    currentRole: 'concierge', conciergeId: 'c-maria', emergencyAccess: [], unlocked: {}, careAccess: careAccess(), visits, approvals, medChecks: [], infoRequests,
  })
  // The week before the demo starts, rebuilt from the seed data so the charts open with history.
  state.history = seedHistory(state)
  return state
}

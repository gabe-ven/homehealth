/** Calendar date in the app's timeline, formatted YYYY-MM-DD. */
export type ISODate = string
/** Date and time, formatted YYYY-MM-DDTHH:mm. */
export type ISODateTime = string

export type OrganizationKind =
  | 'hospital'
  | 'family_doctor'
  | 'pharmacy'
  | 'home_health'
  | 'therapy'
  | 'equipment_vendor'
  | 'insurance'
  | 'county_program'
  | 'family'

export interface Organization {
  id: string
  kind: OrganizationKind
  name: string
  /** The separate system this organization keeps its piece of the record in. */
  system: string
}

export interface Patient {
  id: string
  name: string
  age: number
  condition: string
  dischargeDate: ISODate
  /** Who is home to help. */
  caregiver: string
  conciergeName: string
  organizationIds: string[]
  /** Optional photo URL (served from /public). */
  photo?: string
  /** CareBridge's own ID for this person (master patient index), e.g. CB-000123. */
  cbId: string
  /** Date of birth, when known. Used for identity matching. */
  dob: ISODate | null
  /** The IDs each organization keeps this patient under. Made-up demo values; never a Social Security number. */
  identifiers: PatientIdentifier[]
  /** Home address, shown only to roles that deliver to the home. Made up. */
  address: string
  /** The patient's consent for family access is on file. */
  familyConsent: boolean
  /** Facts each role's snapshot draws on. Made up. */
  care: CareDetails
}

export interface CareDetails {
  dischargeUnit: string
  attending: string
  allergies: string
  prescriber: string
  plan: { name: string; coverage: string }
  /** Who takes deliveries at the home. */
  deliveryContact: { name: string; phone: string } | null
  /** When the home health nurse completed the first visit (due 48 hours after discharge). */
  firstVisitAt: ISODateTime | null
}

/** Who is using the app. The concierge sees everything; every other role sees only its own sections. */
export type RoleId =
  | 'concierge' | 'hospital_cm' | 'home_health_nurse' | 'family_doctor' | 'pharmacist'
  | 'equipment_vendor' | 'insurance_reviewer' | 'family_member'

/** An organization's access to one patient's record. Active only while it is part of the patient's care. */
export interface CareAccess {
  patientId: string
  organizationId: string
  active: boolean
  /** When access last changed. */
  changedAt: ISODateTime
  note: string
  /** When the organization joined the care team (null if it never has). */
  since: ISODateTime | null
  /** When its access ended (null while active or if it never had access). */
  endedAt: ISODateTime | null
}

export interface Visit {
  id: string
  patientId: string
  at: ISODateTime
  organizationId: string
  who: string
  what: string
  /** The first home health visit, due within 48 hours of discharge. */
  first?: boolean
  /** Family said someone will be home for this visit. */
  homeConfirmedAt?: ISODateTime | null
  completedAt?: ISODateTime | null
}

/** A request the insurance plan approves or denies, with what was sent to support it. */
export interface ApprovalRequest {
  id: string
  patientId: string
  item: string
  requestedBy: string
  requestedDate: ISODate
  /** standard: decision due within 7 calendar days of a complete request. urgent: within 72 hours. */
  urgency: 'standard' | 'urgent'
  /** A document tied to an order step arrives when that step is done (e.g. the doctor's signed order). */
  /**
   * requiresStepId: arrives when that order step is done (a signature).
   * requestTaskId: asked for by the reviewer; arrives when its owner closes that task.
   */
  documents: { name: string; from: string; date: ISODate; requiresStepId?: string; requestTaskId?: string }[]
  /** The order step this approval is (the approval step of an equipment order). */
  orderStepId?: string
  /** Or the task that tracks it, for approvals outside an order. */
  taskId?: string
  status: 'pending' | 'approved' | 'denied'
  decidedAt: ISODateTime | null
  decidedBy: string | null
  reason: string | null
}

/** A pharmacist's check of one drug on the reconciled med list. */
/** A question one organization sends another about a patient (e.g. the agency asking the hospital). */
export interface InfoRequest {
  id: string
  patientId: string
  fromOrganizationId: string
  toOrganizationId: string
  askedBy: string
  askedAt: ISODateTime
  /** What is missing, e.g. "Discharge summary". */
  items: string[]
  note: string
  /** The task in the receiving organization's queue. */
  taskId: string
  answer: string | null
  answeredBy: string | null
  answeredAt: ISODateTime | null
}

/** Break-glass access: a concierge opens a record outside their caseload, for 1 hour, with a reason. */
export interface EmergencyGrant {
  id: string
  patientId: string
  conciergeId: string
  reason: string
  grantedAt: ISODateTime
  expiresAt: ISODateTime
  /** The supervisor's review task. */
  reviewTaskId: string
}

export interface MedCheck {
  patientId: string
  /** MedGroup key from reconcile(), e.g. "drug:Metoprolol succinate ER". */
  groupKey: string
  /** Pharmacist: confirmed / conflict. Home health nurse: verified / mismatch. */
  status: 'confirmed' | 'conflict' | 'verified' | 'mismatch'
  note: string
  by: string
  at: ISODateTime
}

/** The kinds of outside IDs CareBridge links to its own CareBridge ID. */
export type IdentifierKind = 'hospital_mrn' | 'home_health_id' | 'pharmacy_id' | 'medicare' | 'insurance_member' | 'county_case'

export interface PatientIdentifier {
  kind: IdentifierKind
  value: string
  /** false after the concierge unlinks it (kept so the link can be restored). */
  linked: boolean
}

/** A fax waiting in the intake inbox until the concierge matches it to a patient. */
export interface InboundFax {
  id: string
  receivedAt: ISODateTime
  text: string
  /** new: not matched yet. linked: attached to an existing patient. new_patient: started a new patient record. */
  status: 'new' | 'linked' | 'new_patient'
  patientId: string | null
}

export type TaskStatus = 'overdue' | 'due_soon' | 'on_track'

export interface Task {
  id: string
  patientId: string
  title: string
  organizationId: string
  /** The person or role accountable for closing this item. */
  owner: string
  dueDate: ISODate
  createdDate: ISODate
  completedDate: ISODate | null
  /** The record this task tracks (e.g. a referral id). Closing that record closes the task. */
  relatedId?: string
  /** Exact deadline, for tasks with an hour-level deadline (urgent family messages: 24 hours). */
  dueAt?: ISODateTime
}

/** The 4 pieces a home health referral needs before it can be sent. */
export type ReferralPiece = 'orderedCare' | 'homeboundReason' | 'checkedMedList' | 'homeHelper'

export interface Referral {
  id: string
  patientId: string
  fromOrganizationId: string
  toOrganizationId: string
  createdDate: ISODate
  sentAt: ISODateTime | null
  /** null means the piece is missing. */
  pieces: Record<ReferralPiece, string | null>
  /** Plain text of the faxed referral, once imported. */
  faxText: string | null
  /** Pieces that were filled from the fax (shown with a "From fax" tag). */
  importedPieces: ReferralPiece[]
  /** Whether the first send had all 4 pieces. null until sent. */
  firstSentComplete: boolean | null
}

/** Where a medication line came from. "added" means the concierge entered it by hand. */
export type MedicationSource = 'hospital' | 'discharge' | 'pharmacy' | 'added'

/** One medication line exactly as one source wrote it. */
export interface Medication {
  id: string
  patientId: string
  source: MedicationSource
  nameAsWritten: string
  dose: string | null
  addedDate: ISODate
  addedBy?: string
}

/** One drug on the checked list, merged from every line that names it. */
export interface CheckedMed {
  id: string
  /** Standard (generic) name from the drug dictionary, or null if no name matched. */
  standardName: string | null
  dose: string | null
  /** Every name the sources used for this drug. */
  namesAsWritten: string[]
  medicationIds: string[]
  /** True when the same drug was listed twice in one source and merged. */
  mergedDoubleDose: boolean
  /** A duplicate the family doctor resolved: the entry they kept. */
  chosenName?: string
}

/** The one checked med list the concierge owns for a patient. */
export interface CheckedMedList {
  patientId: string
  checkedAt: ISODateTime
  checkedBy: string
  items: CheckedMed[]
}

export type OrderStepStatus = 'done' | 'in_progress' | 'not_started'

export interface OrderStep {
  id: string
  organizationId: string
  label: string
  /** The person or role at that organization who owns this step. */
  owner: string
  /**
   * Days allowed for this step. Due dates are computed from the order date:
   * step N is due on orderDate + the allowed days of steps 1..N.
   */
  allowedDays: number
  status: OrderStepStatus
  startedDate: ISODate | null
  completedDate: ISODate | null
  escalatedAt: ISODateTime | null
  /** Vendor's own delivery status for a delivery step, e.g. "Scheduled". */
  vendorStatus?: string | null
  /** Equipment vendor: the date each delivery status was reached. */
  vendorDates?: Record<string, ISODate>
  /** The family doctor declined to sign. */
  declinedAt?: ISODateTime | null
  declineReason?: string | null
}

export interface OrderEvent {
  at: ISODateTime
  text: string
}

export interface Order {
  id: string
  patientId: string
  item: string
  /** What the order is and why, shown to the signing doctor. */
  detail?: { what: string; reason: string; notes: { text: string; from: string; date: ISODate }[] }
  orderDate: ISODate
  steps: OrderStep[]
  events: OrderEvent[]
}

/** Keyword triage of a family message. "unsorted" means no keyword matched. */
export type Triage = 'urgent' | 'routine' | 'unsorted'

export interface Message {
  id: string
  patientId: string
  direction: 'from_family' | 'to_family'
  author: string
  body: string
  sentAt: ISODateTime
  /** Family messages only. */
  triage: Triage | null
  /** The keywords that decided the triage. */
  keywords: string[]
  /** Family messages: when the concierge replied. */
  answeredAt: ISODateTime | null
  /** Concierge replies: the family messages this reply answered. */
  replyToIds: string[]
}

export interface AccessLogEntry {
  id: string
  patientId: string
  at: ISODateTime
  actor: string
  action: string
  reason: string
  /** emergency: a concierge opened a record outside their caseload (break-glass access). */
  kind: 'view' | 'change' | 'emergency'
  /**
   * Hash chain. Each entry stores the previous entry's hash, and its own hash is
   * SHA-256 over (prevHash + its fields). null until the entry is sealed (hashing is async).
   */
  prevHash: string | null
  hash: string | null
}

/** End-of-day numbers for one app date. "Simulate +1 day" records the day that just ended. */
export interface DaySnapshot {
  date: ISODate
  /** Tasks closed on this date. */
  tasksClosed: number
  /** Tasks overdue at the end of this date. */
  overdue: number
  /** Family texts answered within 24 hours, as counted at the end of this date. */
  familyHit: number
  familyTotal: number
}

export interface AppState {
  /** Bump when the shape changes so stale localStorage is discarded. */
  version: 18
  /** The app's current date. "Simulate +1 day" advances it. */
  today: ISODate
  organizations: Organization[]
  patients: Patient[]
  tasks: Task[]
  referrals: Referral[]
  medications: Medication[]
  medLists: CheckedMedList[]
  orders: Order[]
  messages: Message[]
  accessLog: AccessLogEntry[]
  /** Faxed referrals waiting to be matched to a patient (master patient index). */
  faxInbox: InboundFax[]
  /** Demo: who is using the app right now. */
  currentRole: RoleId
  /** Which concierge is signed in (only Maria). Decides the caseload. */
  conciergeId: string
  emergencyAccess: EmergencyGrant[]
  /** Patients each role has opened with a successful lookup (ID + date of birth). */
  unlocked: Partial<Record<RoleId, string[]>>
  careAccess: CareAccess[]
  visits: Visit[]
  approvals: ApprovalRequest[]
  medChecks: MedCheck[]
  infoRequests: InfoRequest[]
  /** Daily history for the dashboard charts, oldest first. Today is computed live. */
  history: DaySnapshot[]
  /** Notification keys the concierge has already seen (bell badge = the rest). */
  seenNotifications: string[]
}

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
}

export interface OrderEvent {
  at: ISODateTime
  text: string
}

export interface Order {
  id: string
  patientId: string
  item: string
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
  kind: 'view' | 'change'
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
  version: 10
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
  /** Daily history for the dashboard charts, oldest first. Today is computed live. */
  history: DaySnapshot[]
  /** Notification keys the concierge has already seen (bell badge = the rest). */
  seenNotifications: string[]
}

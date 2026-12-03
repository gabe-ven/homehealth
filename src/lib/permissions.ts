/**
 * Permissions: the one place that says who can see and do what.
 *
 * - ROLES: each demo role, its made-up user and organization.
 * - SECTIONS: the parts of a patient record.
 * - PERMISSIONS: role × section. A section a role isn't listed for is hidden (it never renders).
 * - canOpenRecord(): a role can open a patient only while its organization is part of that patient's care.
 *
 * Change a row here and the lookup, every view and the Permissions page follow.
 */
import type { AppState, IdentifierKind, Patient, RoleId } from '../types'
import { identifierLabel } from './identity'

export interface Role {
  id: RoleId
  label: string
  /** Made-up user. */
  person: string
  /** Made-up organization name, shown to the user. */
  orgName: string
  /** The organization in the record this role works for. null = CareBridge itself (the concierge). */
  organizationId: string | null
  /** The ID this role's own system uses, suggested in the lookup. */
  ownId: IdentifierKind | null
  /** Family access also needs the patient's consent on file. */
  needsConsent?: boolean
  /** Made-up sign-in email (reserved .example domain). The organization's domain decides the role. */
  email: string
}

export const ROLES: Role[] = [
  { id: 'concierge', label: 'Concierge', person: 'Maria Lopez', orgName: 'CareBridge', organizationId: null, ownId: null, email: 'maria.lopez@carebridge.example' },
  { id: 'hospital_cm', label: 'Hospital case manager', person: 'Dana Whitfield', orgName: 'Valley General Hospital', organizationId: 'org-hospital', ownId: 'hospital_mrn', email: 'dana.whitfield@valleygeneral.example' },
  { id: 'home_health_nurse', label: 'Home health nurse', person: 'Priya Nair, RN', orgName: 'Sunrise Home Health', organizationId: 'org-home-health', ownId: 'home_health_id', email: 'priya.nair@sunrisehomehealth.example' },
  { id: 'family_doctor', label: 'Family doctor', person: 'Dr. Alan Brooks', orgName: 'Brooks Family Medicine', organizationId: 'org-family-doctor', ownId: null, email: 'alan.brooks@brooksfamilymed.example' },
  { id: 'pharmacist', label: 'Pharmacist', person: 'Kevin Tran, PharmD', orgName: 'Main Street Pharmacy', organizationId: 'org-pharmacy', ownId: 'pharmacy_id', email: 'kevin.tran@mainstreetrx.example' },
  { id: 'equipment_vendor', label: 'Equipment vendor', person: 'Rosa Medina', orgName: 'MobilityPlus Medical Supply', organizationId: 'org-equipment', ownId: null, email: 'rosa.medina@mobilityplus.example' },
  { id: 'insurance_reviewer', label: 'Insurance reviewer', person: 'Grace Kim', orgName: 'Golden Valley Health Plan', organizationId: 'org-insurance', ownId: 'insurance_member', email: 'grace.kim@goldenvalleyhp.example' },
  { id: 'family_member', label: 'Family member', person: 'Ellen Smith', orgName: "John's wife", organizationId: 'org-family-john', ownId: null, needsConsent: true, email: 'ellen.smith@family.example' },
]

export const roleById = (id: RoleId): Role => ROLES.find((r) => r.id === id)!

/**
 * CareBridge concierges. A concierge sees only the patients on their own caseload (Patient.conciergeName).
 * Maria Lopez is the only one. A patient not yet assigned belongs to CareBridge intake: outside her caseload,
 * reachable only with emergency access. Made-up people. The supervisor reviews every emergency access.
 */
export interface Concierge { id: string; person: string; email: string; phone: string }
export const CONCIERGES: Concierge[] = [
  { id: 'c-maria', person: 'Maria Lopez', email: 'maria.lopez@carebridge.example', phone: '(555) 010-0123' },
]
/** Who answers for an unassigned patient. Not a sign-in. */
export const INTAKE: Concierge = { id: 'c-intake', person: 'CareBridge intake', email: '', phone: '(555) 010-0100' }
export const SUPERVISOR = 'Renee Alvarez (Concierge supervisor)'
export const conciergeById = (id: string): Concierge => CONCIERGES.find((c) => c.id === id) ?? CONCIERGES[0]
/** The concierge assigned to a patient (Patient.conciergeName). */
export const conciergeFor = (p: { conciergeName: string }): Concierge => CONCIERGES.find((c) => c.person === p.conciergeName) ?? INTAKE
/** Tasks a concierge owns are their own follow-ups: partners never close them. */
export const isConciergeOwner = (owner: string) => owner === INTAKE.person || CONCIERGES.some((c) => c.person === owner)
/** The concierge who owns this sign-in email, if any. Concierges sign in with their exact address. */
export const conciergeForEmail = (email: string): Concierge | null => CONCIERGES.find((c) => c.email === email.trim().toLowerCase()) ?? null
/** Emergency access lasts this long. */
export const EMERGENCY_MINUTES = 60
/** Signed-in sessions end after this long without activity (not in demo mode), with a warning 1 minute before. */
export const IDLE_MINUTES = 15

/**
 * Which role a sign-in gets: the verified organization's email domain decides it, never the user.
 * Family members are invited one by one, so only their exact invited address works.
 */
export function roleForEmail(email: string): Role | null {
  const e = email.trim().toLowerCase()
  const domain = e.split('@')[1]
  if (!domain) return null
  // Concierges and family members are individual accounts: only their exact address works.
  if (conciergeForEmail(e)) return roleById('concierge')
  return ROLES.find((r) => r.id !== 'concierge' && (r.needsConsent ? r.email === e : r.email.split('@')[1] === domain)) ?? null
}

/** How the role appears in the access log: person, role and organization. */
export function actorFor(id: RoleId, conciergeId = 'c-maria'): string {
  const r = roleById(id)
  return id === 'concierge' ? `${conciergeById(conciergeId).person} (Concierge)` : `${r.person} (${r.label}, ${r.orgName})`
}

export type SectionId =
  | 'discharge' | 'referral' | 'meds' | 'orders' | 'signatures' | 'agencyTasks' | 'visits' | 'equipment'
  | 'approvals' | 'careTeam' | 'messages' | 'whoLooked' | 'infoRequests'

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'discharge', label: 'Discharge info' },
  { id: 'referral', label: 'Referral' },
  { id: 'infoRequests', label: 'Questions to the hospital' },
  { id: 'meds', label: 'Med list' },
  { id: 'orders', label: 'Orders' },
  { id: 'signatures', label: 'Orders needing signature' },
  { id: 'agencyTasks', label: 'Agency tasks' },
  { id: 'visits', label: 'Visits' },
  { id: 'equipment', label: 'Equipment order' },
  { id: 'approvals', label: 'Approval requests' },
  { id: 'careTeam', label: 'Care team contacts' },
  { id: 'messages', label: 'Text the concierge' },
  { id: 'whoLooked', label: 'Who looked at the record' },
]

export const sectionLabel = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.label

/**
 * Everything a stakeholder can change. A button, field or store action exists for a role only when
 * one of its sections grants the action. The concierge can do all of them, plus the rest of the workspace.
 */
export type ActionId =
  | 'editReferral' | 'markMedsChecked' | 'confirmMeds' | 'completeOwnTasks' | 'markFirstVisit'
  | 'signOrders' | 'updateDelivery' | 'decideApprovals' | 'textConcierge'
  | 'answerInfoRequests' | 'requestInfo' | 'verifyMeds' | 'resolveDuplicates' | 'requestDocuments' | 'confirmHome'
  /** A short note that becomes an urgent task for the concierge. */
  | 'flagProblem'
  /** Send the concierge a note about this patient; it lands in her Today as a task. */
  | 'messageConcierge'
  /** Concierge only: escalate, move orders, edit meds, IDs, access, replies. */
  | 'manageWorkspace'

export const ACTION_LABEL: Record<ActionId, string> = {
  editReferral: 'Fill, import fax, send',
  markMedsChecked: 'Mark checked',
  confirmMeds: 'Confirm med list, flag a conflict',
  completeOwnTasks: "Close own organization's tasks",
  answerInfoRequests: 'Answer info requests',
  requestInfo: 'Request info from hospital',
  verifyMeds: 'Verified / Mismatch per drug',
  resolveDuplicates: 'Resolve a duplicate',
  requestDocuments: 'Request a missing document',
  confirmHome: "Confirm I'll be home",
  flagProblem: 'Flag a problem',
  markFirstVisit: 'Mark first visit complete',
  signOrders: 'Sign / Decline with reason',
  updateDelivery: 'Update status, confirm delivery',
  decideApprovals: 'Approve / Deny with reason',
  textConcierge: 'Send a text',
  messageConcierge: 'Message the concierge',
  manageWorkspace: 'Everything',
}

/** read: see only. act: see, plus the listed actions. edit: change the section. */
export type Level = 'read' | 'act' | 'edit'
export interface Grant { level: Level; actions?: ActionId[] }

export const PERMISSIONS: Record<RoleId, Partial<Record<SectionId, Grant>>> = {
  // The concierge sees everything, in the full workspace.
  concierge: Object.fromEntries(SECTIONS.map((s) => [s.id, { level: 'edit' }])) as Record<SectionId, Grant>,
  hospital_cm: {
    discharge: { level: 'read' },
    referral: { level: 'edit', actions: ['editReferral'] },
    infoRequests: { level: 'act', actions: ['answerInfoRequests'] },
  },
  home_health_nurse: {
    referral: { level: 'read' },
    infoRequests: { level: 'act', actions: ['requestInfo'] },
    meds: { level: 'act', actions: ['markMedsChecked', 'verifyMeds'] },
    orders: { level: 'read' },
    agencyTasks: { level: 'act', actions: ['completeOwnTasks'] },
    visits: { level: 'act', actions: ['markFirstVisit'] },
  },
  family_doctor: {
    meds: { level: 'act', actions: ['resolveDuplicates'] },
    signatures: { level: 'act', actions: ['signOrders'] },
  },
  pharmacist: {
    meds: { level: 'act', actions: ['confirmMeds'] },
  },
  equipment_vendor: {
    // Delivery address and status only: no diagnosis, no meds.
    equipment: { level: 'act', actions: ['updateDelivery'] },
  },
  insurance_reviewer: {
    approvals: { level: 'act', actions: ['decideApprovals', 'requestDocuments'] },
  },
  family_member: {
    careTeam: { level: 'read' },
    visits: { level: 'act', actions: ['confirmHome'] },
    messages: { level: 'act', actions: ['textConcierge'] },
    whoLooked: { level: 'read' },
  },
}

/**
 * Actions a role has on the whole record, not tied to one section. Every partner can message the concierge,
 * flag a problem, and close tasks assigned to its own organization. The family texts instead of messaging.
 */
const PARTNER_ACTIONS: ActionId[] = ['messageConcierge', 'flagProblem', 'completeOwnTasks']
export const RECORD_ACTIONS: Partial<Record<RoleId, ActionId[]>> = {
  ...Object.fromEntries((['hospital_cm', 'home_health_nurse', 'family_doctor', 'pharmacist', 'equipment_vendor', 'insurance_reviewer'] as RoleId[]).map((r) => [r, PARTNER_ACTIONS])),
  family_member: ['flagProblem'],
}

export const can = (role: RoleId, section: SectionId): Grant | null => PERMISSIONS[role][section] ?? null
export const allowedSections = (role: RoleId): SectionId[] => SECTIONS.map((s) => s.id).filter((id) => can(role, id))

/** May this role do this? The only check buttons, fields and the store use. */
export function canDo(role: RoleId, action: ActionId): boolean {
  if (role === 'concierge') return true
  return !!RECORD_ACTIONS[role]?.includes(action) || Object.values(PERMISSIONS[role]).some((g) => g?.actions?.includes(action))
}

/** "Referral (read), Med list (mark checked), …" */
export function youCanSee(role: RoleId): string {
  if (role === 'concierge') return 'Everything (Concierge)'
  return allowedSections(role).map((id) => {
    const g = can(role, id)!
    return `${sectionLabel(id)} (${g.actions?.length ? g.actions.map((a) => ACTION_LABEL[a].toLowerCase()).join(', ') : g.level})`
  }).join(', ')
}

/** The facts in each role's snapshot strip, under the patient's name. Only these are shown. */
export type SnapshotField =
  | 'age' | 'dob' | 'diagnosis' | 'discharged' | 'dischargeUnit' | 'attending' | 'destinationAgency'
  | 'address' | 'homeHelp' | 'firstVisit' | 'nextVisits' | 'concierge' | 'allergies' | 'prescriber'
  | 'deliveryAddress' | 'deliveryContact' | 'plan' | 'memberId' | 'coverage' | 'requestType' | 'textConcierge' | 'careTeam'

export const SNAPSHOT_LABEL: Record<SnapshotField, string> = {
  age: 'Age', dob: 'Date of birth', diagnosis: 'Diagnosis', discharged: 'Discharged', dischargeUnit: 'Unit',
  attending: 'Attending doctor', destinationAgency: 'Going to', address: 'Home address', homeHelp: 'Home to help',
  firstVisit: 'First visit', nextVisits: 'Next visits', concierge: 'Concierge', allergies: 'Allergies',
  prescriber: 'Prescribing doctor', deliveryAddress: 'Delivery address', deliveryContact: 'Delivery contact',
  plan: 'Plan', memberId: 'Member ID', coverage: 'Coverage', requestType: 'Request type',
  textConcierge: 'Text the concierge', careTeam: 'Care team',
}

export const SNAPSHOT: Record<RoleId, SnapshotField[]> = {
  concierge: [],
  hospital_cm: ['discharged', 'dischargeUnit', 'attending', 'destinationAgency'],
  home_health_nurse: ['age', 'address', 'homeHelp', 'firstVisit', 'nextVisits', 'concierge'],
  family_doctor: ['age', 'dob', 'diagnosis', 'discharged', 'concierge'],
  pharmacist: ['age', 'dob', 'allergies', 'prescriber'],
  equipment_vendor: ['deliveryAddress', 'deliveryContact'],
  insurance_reviewer: ['plan', 'memberId', 'coverage', 'requestType'],
  family_member: ['textConcierge', 'careTeam'],
}

/** The made-up name a role's organization goes by (e.g. "Sunrise Home Health"), else the record's name. */
export function orgDisplayName(organizationId: string, fallback: string): string {
  return ROLES.find((r) => r.organizationId === organizationId)?.orgName ?? fallback
}

/** Whether a role may open this patient's record right now. */
export function canOpenRecord(state: AppState, role: RoleId, patient: Patient): boolean {
  const r = roleById(role)
  if (!r.organizationId) return true
  const access = state.careAccess.find((a) => a.patientId === patient.id && a.organizationId === r.organizationId)
  if (!access?.active) return false
  return !r.needsConsent || patient.familyConsent
}

// ---------- lookup ----------

/** Audit reason for a wrong date of birth. Three of these on one patient within an hour are flagged. */
export const DOB_MISMATCH = 'ID found; date of birth did not match'
export const UNUSUAL_ATTEMPTS = 3
export const UNUSUAL_WINDOW_MINUTES = 60

export type LookupResult =
  | { ok: true; patient: Patient; via: string }
  /** `why` is for the audit log only. The user always sees the same message. */
  | { ok: false; patient: Patient | null; why: string }

const norm = (s: string) => s.toUpperCase().replace(/\s+/g, '')

/** Resolve a CareBridge ID or any linked organization ID, then check date of birth and access. */
export function lookupPatient(state: AppState, role: RoleId, id: string, dob: string): LookupResult {
  const q = norm(id)
  let patient: Patient | null = null
  let via = 'CareBridge ID'
  for (const p of state.patients) {
    if (norm(p.cbId) === q) { patient = p; break }
    const idf = p.identifiers.find((i) => i.linked && norm(i.value) === q)
    if (idf) { patient = p; via = identifierLabel(idf.kind); break }
  }
  if (!patient) return { ok: false, patient: null, why: 'No patient has this ID' }
  if (!patient.dob || patient.dob !== dob) return { ok: false, patient, why: DOB_MISMATCH }
  if (!canOpenRecord(state, role, patient)) {
    const r = roleById(role)
    return { ok: false, patient, why: r.needsConsent && !patient.familyConsent ? 'No family consent on file' : `${r.orgName} is not on the care team` }
  }
  return { ok: true, patient, via }
}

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
}

export const ROLES: Role[] = [
  { id: 'concierge', label: 'Concierge', person: 'Maria Lopez', orgName: 'CareBridge', organizationId: null, ownId: null },
  { id: 'hospital_cm', label: 'Hospital case manager', person: 'Dana Whitfield', orgName: 'Valley General Hospital', organizationId: 'org-hospital', ownId: 'hospital_mrn' },
  { id: 'home_health_nurse', label: 'Home health nurse', person: 'Priya Nair, RN', orgName: 'Sunrise Home Health', organizationId: 'org-home-health', ownId: 'home_health_id' },
  { id: 'family_doctor', label: 'Family doctor', person: 'Dr. Alan Brooks', orgName: 'Brooks Family Medicine', organizationId: 'org-family-doctor', ownId: null },
  { id: 'pharmacist', label: 'Pharmacist', person: 'Kevin Tran, PharmD', orgName: 'Main Street Pharmacy', organizationId: 'org-pharmacy', ownId: 'pharmacy_id' },
  { id: 'equipment_vendor', label: 'Equipment vendor', person: 'Rosa Medina', orgName: 'MobilityPlus Medical Supply', organizationId: 'org-equipment', ownId: null },
  { id: 'insurance_reviewer', label: 'Insurance reviewer', person: 'Grace Kim', orgName: 'Golden Valley Health Plan', organizationId: 'org-insurance', ownId: 'insurance_member' },
  { id: 'family_member', label: 'Family member', person: 'Ellen Smith', orgName: "John's wife", organizationId: 'org-family-john', ownId: null, needsConsent: true },
]

export const roleById = (id: RoleId): Role => ROLES.find((r) => r.id === id)!

/** How the role appears in the access log: person, role and organization. */
export function actorFor(id: RoleId): string {
  const r = roleById(id)
  return id === 'concierge' ? `${r.person} (Concierge)` : `${r.person} (${r.label}, ${r.orgName})`
}

export type SectionId =
  | 'discharge' | 'referral' | 'meds' | 'orders' | 'signatures' | 'agencyTasks' | 'equipment'
  | 'approvals' | 'careTeam' | 'visits' | 'messages' | 'whoLooked'

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'discharge', label: 'Discharge info' },
  { id: 'referral', label: 'Referral' },
  { id: 'meds', label: 'Med list' },
  { id: 'orders', label: 'Orders' },
  { id: 'signatures', label: 'Orders needing signature' },
  { id: 'agencyTasks', label: 'Agency tasks' },
  { id: 'equipment', label: 'Equipment order' },
  { id: 'approvals', label: 'Approval requests' },
  { id: 'careTeam', label: 'Care team contacts' },
  { id: 'visits', label: 'Upcoming visits' },
  { id: 'messages', label: 'Text the concierge' },
  { id: 'whoLooked', label: 'Who looked at the record' },
]

export const sectionLabel = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.label

/** read: see only. act: see, plus the named actions. edit: change the section. */
export type Level = 'read' | 'act' | 'edit'
export interface Grant { level: Level; can?: string }

export const PERMISSIONS: Record<RoleId, Partial<Record<SectionId, Grant>>> = {
  // The concierge sees everything, in the full workspace.
  concierge: Object.fromEntries(SECTIONS.map((s) => [s.id, { level: 'edit' }])) as Record<SectionId, Grant>,
  hospital_cm: {
    discharge: { level: 'read' },
    referral: { level: 'edit', can: 'Fill, import fax, send' },
  },
  home_health_nurse: {
    referral: { level: 'read' },
    meds: { level: 'act', can: 'Mark checked' },
    orders: { level: 'read' },
    agencyTasks: { level: 'act', can: 'Complete' },
  },
  family_doctor: {
    meds: { level: 'read' },
    signatures: { level: 'act', can: 'Sign / Decline with reason' },
  },
  pharmacist: {
    meds: { level: 'act', can: 'Confirm each med, flag a conflict' },
  },
  equipment_vendor: {
    // Delivery address and status only: no diagnosis, no meds.
    equipment: { level: 'act', can: 'Update status, confirm delivery' },
  },
  insurance_reviewer: {
    approvals: { level: 'act', can: 'Approve / Deny with reason' },
  },
  family_member: {
    careTeam: { level: 'read' },
    visits: { level: 'read' },
    messages: { level: 'act', can: 'Send a text' },
    whoLooked: { level: 'read' },
  },
}

export const can = (role: RoleId, section: SectionId): Grant | null => PERMISSIONS[role][section] ?? null
export const allowedSections = (role: RoleId): SectionId[] => SECTIONS.map((s) => s.id).filter((id) => can(role, id))

/** "You can see: Referral (read), Med list (mark checked), …" */
export function youCanSee(role: RoleId): string {
  if (role === 'concierge') return 'Everything (Concierge)'
  return allowedSections(role).map((id) => {
    const g = can(role, id)!
    return `${sectionLabel(id)} (${g.can ? g.can.toLowerCase() : g.level})`
  }).join(', ')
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
  if (!patient.dob || patient.dob !== dob) return { ok: false, patient, why: 'ID found; date of birth did not match' }
  if (!canOpenRecord(state, role, patient)) {
    const r = roleById(role)
    return { ok: false, patient, why: r.needsConsent && !patient.familyConsent ? 'No family consent on file' : `${r.orgName} is not on the care team` }
  }
  return { ok: true, patient, via }
}

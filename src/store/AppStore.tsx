import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react'
import { activeGrant, caseloadState, inCaseload } from './caseload'
import { createSeedState } from '../data/seed'
import { addBusinessDays, addDays, addMinutes, clockTime, formatShort, formatTime, minutesBetween } from '../lib/date'
import { HISTORY_DAYS, snapshotFor } from '../lib/history'
import { triageMessage, URGENT_REPLY_HOURS } from '../lib/triage'
import { parseFax, type FaxParseResult } from '../lib/faxParser'
import { ageOn, identifierLabel, identifierOrgName, nextCbId, readFaxIdentity } from '../lib/identity'
import { pickDose, reconcile } from '../lib/medReconcile'
import { activeStepIndex, stepDueDates } from '../lib/orders'
import { isReferralComplete, referralTaskTitle } from '../lib/referral'
import type { AccessLogEntry, AppState, CheckedMed, IdentifierKind, ISODate, MedCheck, Order, OrganizationKind, ReferralPiece, RoleId } from '../types'
import {
  actorFor, canDo, canOpenRecord, conciergeById, conciergeFor, isConciergeOwner, DOB_MISMATCH, EMERGENCY_MINUTES, SUPERVISOR, lookupPatient, roleById, UNUSUAL_ATTEMPTS, UNUSUAL_WINDOW_MINUTES, type ActionId, type LookupResult,
} from '../lib/permissions'
import { cryptoAvailable, sealChain, type Seal } from '../lib/hashChain'

const STORAGE_KEY = 'carebridge.state'
/** Who is acting right now: person, role and organization (the signed-in concierge for the concierge role). */
const actorOf = (state: AppState) => actorFor(state.currentRole, state.conciergeId)

export type Action =
  | { type: 'completeTask'; taskId: string; note?: string }
  | { type: 'reopenTask'; taskId: string }
  | { type: 'setReferralPiece'; referralId: string; piece: ReferralPiece; value: string }
  | { type: 'importFax'; referralId: string; faxText: string; parsed: FaxParseResult }
  | { type: 'sendReferral'; referralId: string }
  | { type: 'addMedication'; patientId: string; name: string; dose: string }
  | { type: 'removeMedication'; medicationId: string }
  | { type: 'mergeMedList'; patientId: string }
  | { type: 'completeOrderStep'; orderId: string }
  | { type: 'escalateOrderStep'; orderId: string }
  | { type: 'sendFamilyMessage'; patientId: string; body: string }
  | { type: 'replyToFamily'; patientId: string; body: string }
  | { type: 'logView'; patientId: string; action: string; actor: string }
  | { type: 'sealLog'; seals: Record<string, Seal> }
  | { type: 'tamperLog'; patientId?: string }
  | { type: 'escalateTask'; taskId: string }
  | { type: 'sendOrgMessage'; patientId: string; organizationId: string; body: string }
  | { type: 'createPatient'; id: string; input: NewPatientInput }
  | { type: 'linkFax'; faxId: string; patientId: string; reason: string }
  | { type: 'createPatientFromFax'; faxId: string; id: string; reason: string }
  | { type: 'setIdentifierLinked'; patientId: string; kind: IdentifierKind; linked: boolean }
  | { type: 'setRole'; role: RoleId; conciergeId?: string }
  | { type: 'grantEmergencyAccess'; patientId: string; reason: string }
  | { type: 'recordLookup'; enteredId: string; result: LookupResult }
  | { type: 'setCareAccess'; patientId: string; organizationId: string; active: boolean }
  | { type: 'setFamilyConsent'; patientId: string; on: boolean }
  | { type: 'signOrder'; orderId: string }
  | { type: 'declineOrder'; orderId: string; reason: string }
  | { type: 'setVendorStatus'; orderId: string; status: string; date?: ISODate }
  | { type: 'confirmDelivery'; orderId: string; date?: ISODate }
  | { type: 'decideApproval'; approvalId: string; approve: boolean; reason: string }
  | { type: 'markFirstVisit'; patientId: string; date?: ISODate }
  | { type: 'checkMed'; patientId: string; groupKey: string; title: string; status: MedCheck['status']; note: string }
  | { type: 'messageConcierge'; patientId: string; body: string }
  | { type: 'flagProblem'; patientId: string; note: string }
  | { type: 'confirmMedList'; patientId: string }
  | { type: 'resolveDuplicate'; patientId: string; groupKey: string; medicationId: string; dose: string }
  | { type: 'requestInfo'; patientId: string; items: string[]; note: string }
  | { type: 'answerInfoRequest'; requestId: string; answer: string }
  | { type: 'requestDocument'; approvalId: string; name: string; organizationId: string }
  | { type: 'confirmHome'; visitId: string }
  | { type: 'markNotificationsSeen'; keys: string[] }
  | { type: 'advanceDay' }
  | { type: 'reset' }

const nowTime = clockTime

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** A log entry stamped with the app date and the real clock time. */
function logEntry(
  state: AppState, patientId: string, action: string, reason: string, actor = actorOf(state), kind: AccessLogEntry['kind'] = 'change',
): AccessLogEntry {
  return {
    id: newId('log'),
    patientId, at: `${state.today}T${nowTime()}`, actor, action, reason, kind,
    prevHash: null, hash: null, // sealed asynchronously by the provider
  }
}

/** Turn an organization's access to one patient on or off, and log who changed it and why. */
function withAccess(state: AppState, patientId: string, organizationId: string, active: boolean, note: string, actor?: string): AppState {
  const current = state.careAccess.find((a) => a.patientId === patientId && a.organizationId === organizationId)
  if (current?.active === active) return state
  const at = `${state.today}T${nowTime()}`
  const org = state.organizations.find((o) => o.id === organizationId)?.name ?? organizationId
  const entry = {
    patientId, organizationId, active, changedAt: at, note,
    since: active ? at : current?.since ?? null,
    endedAt: active ? null : at,
  }
  return {
    ...state,
    careAccess: current
      ? state.careAccess.map((a) => (a === current ? entry : a))
      : [...state.careAccess, entry],
    accessLog: [...state.accessLog, logEntry(state, patientId, `${active ? 'Granted' : 'Removed'} record access: ${org}`, note, actor)],
  }
}

/**
 * Unusual access: 3 wrong dates of birth for the same patient within an hour (by anyone) opens an urgent task
 * for the concierge and a log entry. One open flag per patient at a time.
 */
function flagUnusualAccess(state: AppState, patientId: string): AppState {
  const now = `${state.today}T${nowTime()}`
  const misses = state.accessLog.filter((e) => e.patientId === patientId && e.reason.startsWith(DOB_MISMATCH)
    && minutesBetween(e.at, now) >= 0 && minutesBetween(e.at, now) <= UNUSUAL_WINDOW_MINUTES)
  const relatedId = `unusual-${patientId}`
  if (misses.length < UNUSUAL_ATTEMPTS || state.tasks.some((t) => t.relatedId === relatedId && !t.completedDate)) return state
  const patient = state.patients.find((p) => p.id === patientId)!
  const who = [...new Set(misses.map((e) => e.actor.split(' (')[0]))].join('; ')
  const orgId = roleById(state.currentRole).organizationId ?? 'org-hospital'
  // Due within 2 hours: shows as urgent in Today and in the bell.
  const { dueDate, dueAt } = inTwoHours(state)
  return {
    ...state,
    tasks: [...state.tasks, {
      id: newId('t'), patientId, title: `Possible unauthorized lookup: ${misses.length} wrong dates of birth for ${patient.name} within an hour (${who})`,
      organizationId: orgId, owner: conciergeOf(state, patientId), dueDate, dueAt, createdDate: state.today, completedDate: null, relatedId,
    }],
    accessLog: [...state.accessLog, logEntry(state, patientId, 'Flagged possible unauthorized lookup',
      `${misses.length} failed date-of-birth attempts within ${UNUSUAL_WINDOW_MINUTES} minutes by ${who}; urgent task sent to the concierge`, 'CareBridge security')],
  }
}

/** An exact deadline 2 hours from now, so the task shows as urgent in Today and in the bell. */
function inTwoHours(state: AppState): { dueDate: ISODate; dueAt: string } {
  const [h, m] = nowTime().split(':').map(Number)
  const mins = h * 60 + m + 120
  const dueDate = mins >= 1440 ? addDays(state.today, 1) : state.today
  return { dueDate, dueAt: `${dueDate}T${String(Math.floor((mins % 1440) / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}` }
}

/** Who picks up a task in each kind of organization. */
const OWNER_FOR: Partial<Record<OrganizationKind, string>> = {
  hospital: 'Hospital case manager', family_doctor: "Doctor's office staff", pharmacy: 'Pharmacist', home_health: 'Home health RN',
  therapy: 'Physical therapist', equipment_vendor: 'Vendor coordinator', insurance: 'Plan reviewer', county_program: 'County caseworker',
}
export const FAMILY_DOCTOR = 'Dr. Alan Brooks'
const isNurseCheck = (s: MedCheck['status']) => s === 'verified' || s === 'mismatch'

/** The concierge on a patient's caseload: follow-up tasks are theirs. */
const conciergeOf = (state: AppState, patientId: string) => {
  const p = state.patients.find((x) => x.id === patientId)
  return p ? conciergeFor(p).person : conciergeById(state.conciergeId).person
}

const closeTasks = (state: AppState, relatedId: string): AppState['tasks'] =>
  state.tasks.map((t) => ((t.relatedId === relatedId || t.id === relatedId) && !t.completedDate ? { ...t, completedDate: state.today } : t))

export interface NewPatientInput {
  name: string
  age: number
  condition: string
  dischargeDate: string
  caregiver: string
  /** Who texts the concierge, e.g. "daughter". Becomes the family organization "<First>'s daughter". */
  familyRelation: string
  dob?: string | null
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'completeTask': {
      const task = state.tasks.find((t) => t.id === action.taskId)
      if (!task || task.completedDate) return state
      return {
        ...state,
        // Closing a task also closes any escalation follow-up that tracks it.
        tasks: state.tasks.map((t) => (t.id === task.id || (t.relatedId === task.id && !t.completedDate) ? { ...t, completedDate: state.today } : t)),
        accessLog: [logEntry(state, task.patientId, `Closed task: ${task.title}`, action.note?.trim() || 'Work queue'), ...state.accessLog],
      }
    }

    case 'reopenTask':
      return { ...state, tasks: state.tasks.map((t) => (t.id === action.taskId ? { ...t, completedDate: null } : t)) }

    case 'setReferralPiece':
      return {
        ...state,
        referrals: state.referrals.map((r) => {
          if (r.id !== action.referralId || r.sentAt) return r
          return {
            ...r,
            pieces: { ...r.pieces, [action.piece]: action.value.trim() ? action.value : null },
            // A piece the concierge edits by hand no longer counts as "from fax".
            importedPieces: r.importedPieces.filter((p) => p !== action.piece),
          }
        }),
      }

    case 'importFax': {
      const ref = state.referrals.find((r) => r.id === action.referralId)
      if (!ref || ref.sentAt) return state
      const pieces = { ...ref.pieces }
      const imported = new Set(ref.importedPieces)
      // Fill only empty pieces: never overwrite what the concierge typed.
      ;(Object.entries(action.parsed.found) as [ReferralPiece, string][]).forEach(([piece, value]) => {
        if (!pieces[piece]?.trim()) { pieces[piece] = value; imported.add(piece) }
      })
      const filled = Object.keys(action.parsed.found).length
      return {
        ...state,
        referrals: state.referrals.map((r) => (r.id === ref.id
          ? { ...r, pieces, faxText: action.faxText, importedPieces: [...imported] } : r)),
        accessLog: [
          ...state.accessLog,
          logEntry(state, ref.patientId, 'Imported faxed referral', `Found ${filled} of 4 required pieces`),
        ],
      }
    }

    case 'sendReferral': {
      const ref = state.referrals.find((r) => r.id === action.referralId)
      if (!ref || ref.sentAt || !isReferralComplete(ref)) return state
      const at = `${state.today}T${nowTime()}`
      const to = state.organizations.find((o) => o.id === ref.toOrganizationId)?.name ?? 'agency'
      const sent: AppState = {
        ...state,
        // Send is blocked until all 4 pieces are in, so every CareBridge send is complete the first time.
        referrals: state.referrals.map((r) => (r.id === ref.id ? { ...r, sentAt: at, firstSentComplete: true } : r)),
        // Sending closes every open task that tracks this referral.
        tasks: state.tasks.map((t) => (t.relatedId === ref.id && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, ref.patientId, `Sent complete referral to ${to}`, 'All 4 required pieces complete'), at },
          ...state.accessLog,
        ],
      }
      // The agency joins the care team once it has the referral.
      return withAccess(sent, ref.patientId, ref.toOrganizationId, true, 'Received the referral', 'CareBridge access rules')
    }

    case 'addMedication': {
      const name = action.name.trim()
      if (!name) return state
      return {
        ...state,
        medications: [...state.medications, {
          id: newId('med'), patientId: action.patientId, source: 'added', nameAsWritten: name,
          dose: action.dose.trim() || null, addedDate: state.today, addedBy: actorOf(state),
        }],
        accessLog: [logEntry(state, action.patientId, `Added medication: ${name}`, 'Med list'), ...state.accessLog],
      }
    }

    case 'removeMedication': {
      const med = state.medications.find((m) => m.id === action.medicationId)
      if (!med || med.source !== 'added') return state // source lists are read-only
      return {
        ...state,
        medications: state.medications.filter((m) => m.id !== med.id),
        accessLog: [logEntry(state, med.patientId, `Removed added medication: ${med.nameAsWritten}`, 'Med list'), ...state.accessLog],
      }
    }

    case 'mergeMedList': {
      const groups = reconcile(state.medications.filter((m) => m.patientId === action.patientId))
      if (!groups.length) return state
      const items: CheckedMed[] = groups.map((g) => ({
        id: newId('cm'),
        standardName: g.match.kind === 'matched' ? g.match.drug.standardName : null,
        dose: pickDose(g.entries),
        namesAsWritten: [...new Set(g.entries.map((e) => e.nameAsWritten))],
        medicationIds: g.entries.map((e) => e.id),
        mergedDoubleDose: g.doubleDoseSources.length > 0,
      }))
      const at = `${state.today}T${nowTime()}`
      const merged = items.filter((i) => i.mergedDoubleDose).length
      const relatedId = `medlist-${action.patientId}`
      return {
        ...state,
        medLists: [
          ...state.medLists.filter((l) => l.patientId !== action.patientId),
          { patientId: action.patientId, checkedAt: at, checkedBy: actorOf(state), items },
        ],
        tasks: state.tasks.map((t) => (t.relatedId === relatedId && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, action.patientId, `Merged med list into one checked list (${items.length} medications)`,
            merged ? `Resolved ${merged} possible double dose` : 'Reconciled 3 sources'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'completeOrderStep': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0) return state
      const at = `${state.today}T${nowTime()}`
      const step = order.steps[i]
      const next = order.steps[i + 1]
      const orgName = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
      const updated: Order = {
        ...order,
        // Ownership moves: this step is done, the next one starts today.
        steps: order.steps.map((s, j) =>
          j === i ? { ...s, status: 'done', completedDate: state.today }
          : j === i + 1 ? { ...s, status: 'in_progress', startedDate: state.today }
          : s),
        events: [...order.events, {
          at,
          text: next
            ? `${orgName(step.organizationId)} completed “${step.label}”. Now with ${orgName(next.organizationId)} (${next.owner}).`
            : `${orgName(step.organizationId)} completed “${step.label}”. Order complete.`,
        }],
      }
      return {
        ...state,
        orders: state.orders.map((o) => (o.id === order.id ? updated : o)),
        // Close every open task tracking the finished step (including escalations).
        tasks: state.tasks.map((t) => (t.relatedId === step.id && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, order.patientId, `Marked “${step.label}” complete on ${order.item.toLowerCase()} order`,
            next ? `Handed off to ${orgName(next.organizationId)}` : 'Order complete'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'escalateOrderStep': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0 || order.steps[i].escalatedAt) return state
      const at = `${state.today}T${nowTime()}`
      const step = order.steps[i]
      const orgName = state.organizations.find((o) => o.id === step.organizationId)?.name ?? step.organizationId
      const due = stepDueDates(order)[i]
      return {
        ...state,
        orders: state.orders.map((o) => (o.id !== order.id ? o : {
          ...o,
          steps: o.steps.map((s, j) => (j === i ? { ...s, escalatedAt: at } : s)),
          events: [...o.events, { at, text: `Escalated “${step.label}” to ${orgName}.` }],
        })),
        tasks: [...state.tasks, {
          id: newId('t'), patientId: order.patientId,
          title: `Escalated: ${step.label.toLowerCase()} for ${order.item.toLowerCase()}`,
          organizationId: step.organizationId, owner: conciergeOf(state, order.patientId),
          dueDate: addDays(state.today, 1), createdDate: state.today, completedDate: null, relatedId: step.id,
        }],
        accessLog: [
          { ...logEntry(state, order.patientId, `Escalated “${step.label}” to ${orgName}`, `Step due ${formatShort(due)}; follow-up task added to Today`), at },
          ...state.accessLog,
        ],
      }
    }

    case 'sendFamilyMessage': {
      const body = action.body.trim()
      const patient = state.patients.find((p) => p.id === action.patientId)
      const familyOrg = state.organizations.find((o) => o.kind === 'family' && patient?.organizationIds.includes(o.id))
      if (!body || !patient || !familyOrg) return state
      const at = `${state.today}T${nowTime()}`
      const { triage, keywords } = triageMessage(body)
      const msg = {
        id: newId('msg'), patientId: patient.id, direction: 'from_family' as const, author: familyOrg.name, body, sentAt: at,
        triage, keywords, answeredAt: null, replyToIds: [],
      }
      if (triage !== 'urgent') return { ...state, messages: [...state.messages, msg] }

      // Urgent: a reply task with a 24-hour deadline goes straight into Today.
      const deadlineDate = addDays(state.today, URGENT_REPLY_HOURS / 24)
      const snippet = body.length > 48 ? `${body.slice(0, 45)}…` : body
      return {
        ...state,
        messages: [...state.messages, msg],
        tasks: [...state.tasks, {
          id: newId('t'), patientId: patient.id, title: `Reply to urgent family message: “${snippet}”`,
          organizationId: familyOrg.id, owner: conciergeOf(state, patient.id), dueDate: deadlineDate, dueAt: `${deadlineDate}T${at.slice(11)}`,
          createdDate: state.today, completedDate: null, relatedId: msg.id,
        }],
        accessLog: [
          { ...logEntry(state, patient.id, `Tagged family message as urgent (${keywords.join(', ')})`,
            `${URGENT_REPLY_HOURS}-hour reply task added to Today`, 'CareBridge triage'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'replyToFamily': {
      const body = action.body.trim()
      if (!body) return state
      const at = `${state.today}T${nowTime()}`
      // A reply answers every family message still waiting for one.
      const waiting = state.messages.filter((m) => m.patientId === action.patientId && m.direction === 'from_family' && !m.answeredAt)
      const ids = new Set(waiting.map((m) => m.id))
      return {
        ...state,
        messages: [
          ...state.messages.map((m) => (ids.has(m.id) ? { ...m, answeredAt: at } : m)),
          {
            id: newId('msg'), patientId: action.patientId, direction: 'to_family', author: conciergeById(state.conciergeId).person, body, sentAt: at,
            triage: null, keywords: [], answeredAt: null, replyToIds: [...ids],
          },
        ],
        tasks: state.tasks.map((t) => (t.relatedId && ids.has(t.relatedId) && !t.completedDate ? { ...t, completedDate: state.today } : t)),
        accessLog: [
          { ...logEntry(state, action.patientId, 'Replied to family message', waiting.length ? `Answered ${waiting.length} waiting message${waiting.length > 1 ? 's' : ''}` : 'Follow-up'), at },
          ...state.accessLog,
        ],
      }
    }

    case 'logView': {
      // Skip an identical view by the same person within the same minute (tab re-renders, React dev double effects).
      const entry = logEntry(state, action.patientId, action.action, 'Opened in CareBridge', action.actor, 'view')
      const last = [...state.accessLog].reverse().find((e) => e.patientId === action.patientId)
      if (last && last.actor === entry.actor && last.action === entry.action && last.at === entry.at) return state
      return { ...state, accessLog: [...state.accessLog, entry] }
    }

    case 'sealLog':
      return {
        ...state,
        accessLog: state.accessLog.map((e) => (!e.hash && action.seals[e.id] ? { ...e, ...action.seals[e.id] } : e)),
      }

    case 'tamperLog': {
      // Demo only: quietly edit an old entry without re-hashing, the way someone altering records would.
      // Picks this patient's second-oldest entry so the break shows mid-chain.
      const own = state.accessLog.filter((e) => e.hash && (!action.patientId || e.patientId === action.patientId))
      const target = own[1] ?? own[0]
      if (!target) return state
      return {
        ...state,
        accessLog: state.accessLog.map((e) => (e.id === target.id ? { ...e, actor: 'Unknown user', action: `${e.action} (edited)` } : e)),
      }
    }

    case 'escalateTask': {
      const task = state.tasks.find((t) => t.id === action.taskId)
      if (!task || task.completedDate) return state
      if (state.tasks.some((t) => t.relatedId === task.id && !t.completedDate)) return state // already escalated
      const org = state.organizations.find((o) => o.id === task.organizationId)?.name ?? 'organization'
      return {
        ...state,
        tasks: [...state.tasks, {
          id: newId('t'), patientId: task.patientId, title: `Escalated: ${task.title.charAt(0).toLowerCase()}${task.title.slice(1)}`,
          organizationId: task.organizationId, owner: conciergeOf(state, task.patientId), dueDate: addDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: task.id,
        }],
        accessLog: [...state.accessLog, logEntry(state, task.patientId, `Escalated “${task.title}” to ${org}`, 'Follow-up task added to Today')],
      }
    }

    case 'sendOrgMessage': {
      const org = state.organizations.find((o) => o.id === action.organizationId)?.name ?? 'organization'
      const body = action.body.trim()
      if (!body) return state
      const snippet = body.length > 60 ? `${body.slice(0, 57)}…` : body
      return { ...state, accessLog: [...state.accessLog, logEntry(state, action.patientId, `Sent message to ${org}: “${snippet}”`, 'Assist draft')] }
    }

    case 'createPatient': {
      const { input, id } = action
      const first = input.name.trim().split(/\s+/)[0]
      const familyOrg = { id: `org-family-${id}`, kind: 'family' as const, name: `${first}'s ${input.familyRelation.trim() || 'family'}`, system: 'Texts with the concierge' }
      const shared = state.organizations.filter((o) => o.kind !== 'family').map((o) => o.id)
      const refId = `ref-${id}`
      const created = input.dischargeDate
      return {
        ...state,
        organizations: [...state.organizations, familyOrg],
        patients: [...state.patients, {
          id, name: input.name.trim(), age: input.age, condition: input.condition.trim(), dischargeDate: created,
          caregiver: input.caregiver.trim(), conciergeName: conciergeById(state.conciergeId).person, organizationIds: [...shared, familyOrg.id],
          cbId: nextCbId(state.patients), dob: input.dob ?? null, identifiers: [], address: '', familyConsent: false,
          care: {
            dischargeUnit: 'Not recorded', attending: 'Not recorded', allergies: 'Not recorded', prescriber: 'Not recorded',
            plan: { name: 'Not recorded', coverage: 'Not recorded' }, deliveryContact: null, firstVisitAt: null,
          },
        }],
        // The hospital and pharmacy have work from day one; the family gets access once consent is on file.
        careAccess: [...state.careAccess, ...['org-hospital', 'org-pharmacy', familyOrg.id].map((organizationId) => ({
          patientId: id, organizationId, active: true, changedAt: `${state.today}T${nowTime()}`, note: 'On the care team since intake',
          since: `${state.today}T${nowTime()}`, endedAt: null,
        }))],
        referrals: [...state.referrals, {
          id: refId, patientId: id, fromOrganizationId: 'org-hospital', toOrganizationId: 'org-home-health', createdDate: created,
          sentAt: null, faxText: null, importedPieces: [], firstSentComplete: null,
          pieces: { orderedCare: null, homeboundReason: null, checkedMedList: null, homeHelper: input.caregiver.trim() || null },
        }],
        // Every new case starts with its first two handoffs owned and dated.
        tasks: [
          ...state.tasks,
          { id: newId('t'), patientId: id, title: 'Complete home health referral', organizationId: 'org-hospital', owner: conciergeById(state.conciergeId).person,
            dueDate: addDays(created, 2), createdDate: state.today, completedDate: null, relatedId: refId },
          { id: newId('t'), patientId: id, title: 'Reconcile med list', organizationId: 'org-pharmacy', owner: conciergeById(state.conciergeId).person,
            dueDate: addDays(created, 5), createdDate: state.today, completedDate: null, relatedId: `medlist-${id}` },
        ],
        accessLog: [...state.accessLog, logEntry(state, id, 'Created patient record', 'New case')],
      }
    }

    case 'linkFax': {
      // Attach a matched fax to an existing patient, then fill that patient's open referral from it.
      const fax = state.faxInbox.find((f) => f.id === action.faxId)
      const patient = state.patients.find((p) => p.id === action.patientId)
      if (!fax || fax.status !== 'new' || !patient) return state
      const who = readFaxIdentity(fax.text).nameAsWritten ?? 'unnamed patient'
      let next: AppState = {
        ...state,
        faxInbox: state.faxInbox.map((f) => (f.id === fax.id ? { ...f, status: 'linked', patientId: patient.id } : f)),
        accessLog: [...state.accessLog,
          logEntry(state, patient.id, `Linked faxed referral (${who}) to ${patient.name}, ${patient.cbId}`, action.reason)],
      }
      const ref = next.referrals.find((r) => r.patientId === patient.id && !r.sentAt && !r.faxText)
      if (ref) next = reducer(next, { type: 'importFax', referralId: ref.id, faxText: fax.text, parsed: parseFax(fax.text) })
      return next
    }

    case 'createPatientFromFax': {
      // The concierge decided the fax is a different person: start a new record from what the fax says.
      const fax = state.faxInbox.find((f) => f.id === action.faxId)
      if (!fax || fax.status !== 'new') return state
      const idn = readFaxIdentity(fax.text)
      const parsed = parseFax(fax.text)
      const age = Number(/AGE:\s*(\d+)/.exec(fax.text)?.[1]) || (idn.dob ? ageOn(idn.dob, state.today) : 0)
      let next = reducer(state, {
        type: 'createPatient', id: action.id,
        input: {
          name: idn.name ?? 'Unnamed patient', age, condition: idn.diagnosis ? `${idn.diagnosis}.` : '',
          dischargeDate: state.today, caregiver: parsed.found.homeHelper ?? '', familyRelation: 'family', dob: idn.dob,
        },
      })
      const patient = next.patients.find((p) => p.id === action.id)!
      next = {
        ...next,
        patients: next.patients.map((p) => (p.id !== patient.id || !idn.mrn ? p
          : { ...p, identifiers: [{ kind: 'hospital_mrn', value: idn.mrn, linked: true }] })),
        // Let the fax fill (and tag) every piece, including who is home to help.
        referrals: next.referrals.map((r) => (r.patientId === patient.id ? { ...r, pieces: { ...r.pieces, homeHelper: null } } : r)),
        faxInbox: next.faxInbox.map((f) => (f.id === fax.id ? { ...f, status: 'new_patient', patientId: patient.id } : f)),
        accessLog: [...next.accessLog,
          logEntry(next, patient.id, `Linked faxed referral (${idn.nameAsWritten ?? 'unnamed'}) to new patient ${patient.cbId}`, action.reason)],
      }
      return reducer(next, { type: 'importFax', referralId: `ref-${patient.id}`, faxText: fax.text, parsed })
    }

    case 'setIdentifierLinked': {
      const patient = state.patients.find((p) => p.id === action.patientId)
      const idf = patient?.identifiers.find((i) => i.kind === action.kind)
      if (!patient || !idf || idf.linked === action.linked) return state
      const orgName = (id: string) => state.organizations.find((o) => o.id === id)?.name ?? id
      const what = `${identifierLabel(idf.kind)} ${idf.value} (${identifierOrgName(idf.kind, orgName)})`
      return {
        ...state,
        patients: state.patients.map((p) => (p.id !== patient.id ? p
          : { ...p, identifiers: p.identifiers.map((i) => (i.kind === action.kind ? { ...i, linked: action.linked } : i)) })),
        accessLog: [...state.accessLog, logEntry(state, patient.id,
          `${action.linked ? 'Linked' : 'Unlinked'} ${what} ${action.linked ? 'to' : 'from'} ${patient.cbId}`,
          action.linked ? 'Identity confirmed by concierge' : 'Removed from identity match by concierge')],
      }
    }

    case 'setRole': {
      const conciergeId = action.conciergeId ?? state.conciergeId
      return state.currentRole === action.role && state.conciergeId === conciergeId ? state : { ...state, currentRole: action.role, conciergeId }
    }

    case 'grantEmergencyAccess': {
      // Break-glass: a record outside this concierge's caseload, opened for 1 hour with a reason, reviewed by the supervisor.
      const p = state.patients.find((x) => x.id === action.patientId)
      const reason = action.reason.trim()
      if (state.currentRole !== 'concierge' || !p || !reason || inCaseload(state, p) || activeGrant(state, p.id)) return state
      const at = `${state.today}T${nowTime()}`
      const expiresAt = addMinutes(at, EMERGENCY_MINUTES)
      const me = conciergeById(state.conciergeId).person
      const id = newId('ea')
      const reviewTaskId = newId('t')
      return {
        ...state,
        emergencyAccess: [...state.emergencyAccess, { id, patientId: p.id, conciergeId: state.conciergeId, reason, grantedAt: at, expiresAt, reviewTaskId }],
        // Filed with the supervisor, not a partner: it stays out of Today and the scorecards.
        tasks: [...state.tasks, {
          id: reviewTaskId, patientId: p.id, title: `Review emergency access: ${me} opened ${p.name}'s record (“${reason}”)`,
          organizationId: 'carebridge-supervisor', owner: SUPERVISOR, dueDate: addBusinessDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: `emergency-${id}`,
        }],
        accessLog: [...state.accessLog, logEntry(state, p.id, 'Emergency access: opened a record outside their caseload',
          `“${reason}” · 1 hour, until ${formatTime(expiresAt.slice(11))} · review sent to ${SUPERVISOR.split(' (')[0]}`, undefined, 'emergency')],
      }
    }

    case 'recordLookup': {
      // Every lookup is logged with person, role, organization and time, found or not.
      const { result } = action
      const role = state.currentRole
      const entry = logEntry(state, result.patient?.id ?? '', result.ok ? `Looked up patient by ${result.via}: opened record` : 'Patient lookup: no patient found or not authorized',
        result.ok ? 'ID and date of birth matched; on the care team' : `${result.why} (entered “${action.enteredId.trim().slice(0, 24)}”)`, undefined, 'view')
      const mine = state.unlocked[role] ?? []
      const next: AppState = {
        ...state,
        accessLog: [...state.accessLog, entry],
        unlocked: result.ok && !mine.includes(result.patient.id) ? { ...state.unlocked, [role]: [...mine, result.patient.id] } : state.unlocked,
      }
      return !result.ok && result.patient && result.why === DOB_MISMATCH ? flagUnusualAccess(next, result.patient.id) : next
    }

    case 'setCareAccess':
      return withAccess(state, action.patientId, action.organizationId, action.active,
        action.active ? 'Added to the care team by the concierge' : 'Removed from the care team by the concierge')

    case 'setFamilyConsent': {
      const p = state.patients.find((x) => x.id === action.patientId)
      if (!p || p.familyConsent === action.on) return state
      return {
        ...state,
        patients: state.patients.map((x) => (x.id === p.id ? { ...x, familyConsent: action.on } : x)),
        accessLog: [...state.accessLog, logEntry(state, p.id, action.on ? 'Recorded family access consent' : 'Withdrew family access consent', 'Patient consent form')],
      }
    }

    case 'signOrder': {
      // Family doctor: sign the step waiting on them. Hands the order to the next organization.
      const order = state.orders.find((o) => o.id === action.orderId)
      const step = order?.steps[activeStepIndex(order)]
      if (!order || !step || step.organizationId !== 'org-family-doctor') return state
      const next = reducer(state, { type: 'completeOrderStep', orderId: order.id })
      return { ...next, accessLog: [...next.accessLog, logEntry(state, order.patientId, `Signed ${order.item.toLowerCase()} order`, 'Signature on order')] }
    }

    case 'declineOrder': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      const reason = action.reason.trim()
      if (!order || i < 0 || order.steps[i].organizationId !== 'org-family-doctor' || !reason) return state
      const step = order.steps[i]
      const at = `${state.today}T${nowTime()}`
      return {
        ...state,
        orders: state.orders.map((o) => (o.id !== order.id ? o : {
          ...o,
          steps: o.steps.map((s, j) => (j === i ? { ...s, declinedAt: at, declineReason: reason } : s)),
          events: [...o.events, { at, text: `Family doctor declined to sign: “${reason}”.` }],
        })),
        // The doctor answered, so their signature task closes; the concierge follows up. Signing later closes it.
        tasks: [...closeTasks(state, step.id), {
          id: newId('t'), patientId: order.patientId, title: `Doctor declined to sign ${order.item.toLowerCase()} order (“${reason}”): follow up`,
          organizationId: 'org-family-doctor', owner: conciergeOf(state, order.patientId), dueDate: addDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: step.id,
        }],
        accessLog: [...state.accessLog, logEntry(state, order.patientId, `Declined to sign ${order.item.toLowerCase()} order`, reason)],
      }
    }

    case 'setVendorStatus': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0 || order.steps[i].organizationId !== 'org-equipment' || order.steps[i].vendorStatus === action.status) return state
      const date = action.date && action.date <= state.today ? action.date : state.today
      const at = `${state.today}T${nowTime()}`
      return {
        ...state,
        orders: state.orders.map((o) => (o.id !== order.id ? o : {
          ...o,
          steps: o.steps.map((s, j) => (j === i ? { ...s, vendorStatus: action.status, vendorDates: { ...s.vendorDates, [action.status]: date } } : s)),
          events: [...o.events, { at, text: `Equipment vendor updated delivery status: ${action.status} (${formatShort(date)}).` }],
        })),
        accessLog: [...state.accessLog, logEntry(state, order.patientId, `Updated ${order.item.toLowerCase()} delivery status: ${action.status}`, `As of ${formatShort(date)}`)],
      }
    }

    case 'confirmDelivery': {
      const order = state.orders.find((o) => o.id === action.orderId)
      const i = order ? activeStepIndex(order) : -1
      if (!order || i < 0 || order.steps[i].organizationId !== 'org-equipment') return state
      const date = action.date && action.date <= state.today ? action.date : state.today
      const next = reducer(state, { type: 'completeOrderStep', orderId: order.id })
      const step = order.steps[i]
      return {
        ...next,
        orders: next.orders.map((o) => (o.id !== order.id ? o : {
          ...o,
          steps: o.steps.map((s, j) => (j === i ? { ...s, vendorStatus: 'Delivered', completedDate: date, vendorDates: { ...step.vendorDates, Delivered: date } } : s)),
        })),
        // Delivery closes the equipment handoff and asks the agency's nurse to check the fit at home.
        tasks: [...next.tasks.map((t) => (t.relatedId === step.id && t.completedDate ? { ...t, completedDate: date } : t)), {
          id: newId('t'), patientId: order.patientId, title: `Confirm fit: ${order.item.toLowerCase()} delivered ${formatShort(date)}`,
          organizationId: 'org-home-health', owner: 'Home health RN', dueDate: addBusinessDays(state.today, 2),
          createdDate: state.today, completedDate: null, relatedId: `fit-${order.id}`,
        }],
        accessLog: [...next.accessLog, logEntry(state, order.patientId, `Confirmed delivery: ${order.item.toLowerCase()}`, `Delivered ${formatShort(date)}; home health asked to confirm fit`)],
      }
    }

    case 'decideApproval': {
      const apr = state.approvals.find((a) => a.id === action.approvalId)
      const reason = action.reason.trim()
      // Both decisions need a reason on record.
      if (!apr || apr.status !== 'pending' || !reason) return state
      const at = `${state.today}T${nowTime()}`
      const order = apr.orderStepId ? state.orders.find((o) => o.steps.some((s) => s.id === apr.orderStepId)) : undefined
      // An approval that belongs to an order can be decided only once it's the insurer's turn.
      if (order && order.steps[activeStepIndex(order)]?.id !== apr.orderStepId) return state
      let next: AppState = {
        ...state,
        approvals: state.approvals.map((a) => (a.id === apr.id
          ? { ...a, status: action.approve ? 'approved' : 'denied', decidedAt: at, decidedBy: actorOf(state), reason: reason || null } : a)),
      }
      if (action.approve) {
        next = order ? reducer(next, { type: 'completeOrderStep', orderId: order.id }) : { ...next, tasks: closeTasks(next, apr.taskId!) }
      } else {
        const relatedId = apr.orderStepId ?? apr.taskId!
        next = {
          ...next,
          orders: order ? next.orders.map((o) => (o.id !== order.id ? o : { ...o, events: [...o.events, { at, text: `Insurance plan denied approval: “${reason}”.` }] })) : next.orders,
          tasks: [...closeTasks(next, relatedId), {
            id: newId('t'), patientId: apr.patientId, title: `Insurance denied ${apr.item.toLowerCase()} (“${reason}”): appeal or resubmit`,
            organizationId: 'org-insurance', owner: conciergeOf(state, apr.patientId), dueDate: addDays(state.today, 1),
            createdDate: state.today, completedDate: null,
          }],
        }
      }
      return {
        ...next,
        accessLog: [...next.accessLog, logEntry(state, apr.patientId, `${action.approve ? 'Approved' : 'Denied'}: ${apr.item.toLowerCase()}`,
          reason)],
      }
    }

    case 'markFirstVisit': {
      const p = state.patients.find((x) => x.id === action.patientId)
      if (!p || p.care.firstVisitAt) return state
      // The visit date: no earlier than discharge, no later than today.
      const date = action.date && action.date >= p.dischargeDate && action.date <= state.today ? action.date : state.today
      const at = `${date}T${nowTime()}`
      return {
        ...state,
        patients: state.patients.map((x) => (x.id === p.id ? { ...x, care: { ...x.care, firstVisitAt: at } } : x)),
        visits: state.visits.map((v) => (v.patientId === p.id && v.first && !v.completedAt ? { ...v, completedAt: at } : v)),
        // Closes the first-visit task on the visit date, so Today, the Handoff Map and the scorecard show it done.
        tasks: state.tasks.map((t) => (t.relatedId === `firstvisit-${p.id}` && !t.completedDate ? { ...t, completedDate: date } : t)),
        accessLog: [...state.accessLog, logEntry(state, p.id, 'Completed first home health visit', `Visit on ${formatShort(date)}; due 48 hours after discharge`)],
      }
    }

    case 'checkMed': {
      const note = action.note.trim()
      const problem = action.status === 'conflict' || action.status === 'mismatch'
      if (problem && !note) return state
      const nurse = isNurseCheck(action.status)
      const at = `${state.today}T${nowTime()}`
      const check: MedCheck = { patientId: action.patientId, groupKey: action.groupKey, status: action.status, note, by: actorOf(state), at }
      const VERB: Record<MedCheck['status'], string> = { confirmed: 'Confirmed', verified: 'Verified', conflict: 'Flagged a conflict:', mismatch: 'Found a mismatch:' }
      let next: AppState = {
        ...state,
        // The pharmacist's and the nurse's checks are kept apart: one doesn't overwrite the other.
        medChecks: [...state.medChecks.filter((c) => !(c.patientId === action.patientId && c.groupKey === action.groupKey && isNurseCheck(c.status) === nurse)), check],
        accessLog: [...state.accessLog, logEntry(state, action.patientId,
          problem ? `${VERB[action.status]} ${action.title}` : `${VERB[action.status]} ${action.title} on the med list`,
          note || (nurse ? 'Checked against the bottles at home' : 'Pharmacist check'))],
      }
      const relatedId = `medcheck-${action.patientId}-${action.groupKey}`
      if (problem) {
        // A conflict or mismatch goes to the family doctor, who decides what's right.
        next.tasks = [...next.tasks, {
          id: newId('t'), patientId: action.patientId,
          title: `${nurse ? 'Med mismatch found by home health nurse' : 'Med conflict flagged by pharmacist'}: ${action.title} (“${note}”)`,
          organizationId: 'org-family-doctor', owner: FAMILY_DOCTOR, dueDate: addBusinessDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId,
        }]
      } else {
        // Confirming closes a problem raised earlier on this drug, unless the other role still reports one.
        if (!state.medChecks.some((c) => c.patientId === action.patientId && c.groupKey === action.groupKey && isNurseCheck(c.status) !== nurse && (c.status === 'conflict' || c.status === 'mismatch'))) {
          next.tasks = closeTasks(next, relatedId)
        }
        // Every drug confirmed (pharmacist) or verified (nurse): the med list counts as checked.
        const done = nurse ? 'verified' : 'confirmed'
        const groups = reconcile(next.medications.filter((m) => m.patientId === action.patientId))
        const mine = next.medChecks.filter((c) => c.patientId === action.patientId)
        if (groups.length && groups.every((g) => mine.some((c) => c.groupKey === g.key && c.status === done))) {
          next = reducer(next, { type: 'mergeMedList', patientId: action.patientId })
        }
      }
      return next
    }

    case 'messageConcierge': {
      // A stakeholder's note becomes a task in the concierge's Today, under their organization.
      const body = action.body.trim()
      const r = roleById(state.currentRole)
      if (!body || !r.organizationId) return state
      const snippet = body.length > 60 ? `${body.slice(0, 57)}…` : body
      return {
        ...state,
        tasks: [...state.tasks, {
          id: newId('t'), patientId: action.patientId, title: `Message from ${r.person} (${r.orgName}): “${snippet}”`,
          organizationId: r.organizationId, owner: conciergeOf(state, action.patientId), dueDate: addDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: `note-${action.patientId}`,
        }],
        accessLog: [...state.accessLog, logEntry(state, action.patientId, 'Messaged the concierge', snippet)],
      }
    }

    case 'flagProblem': {
      // Urgent: due within 2 hours in Maria's Today and in her bell.
      const note = action.note.trim()
      const r = roleById(state.currentRole)
      if (!note || !r.organizationId) return state
      const snippet = note.length > 60 ? `${note.slice(0, 57)}…` : note
      const id = newId('t')
      return {
        ...state,
        tasks: [...state.tasks, {
          id, patientId: action.patientId, title: `Problem flagged by ${r.person} (${r.orgName}): “${snippet}”`,
          organizationId: r.organizationId, owner: conciergeOf(state, action.patientId), ...inTwoHours(state),
          createdDate: state.today, completedDate: null, relatedId: `flag-${id}`,
        }],
        accessLog: [...state.accessLog, logEntry(state, action.patientId, 'Flagged a problem for the concierge', snippet)],
      }
    }

    case 'confirmMedList': {
      // Pharmacist: every drug confirmed at once. The list then counts as checked (merged once, below).
      const groups = reconcile(state.medications.filter((m) => m.patientId === action.patientId))
      const left = groups.filter((g) => !state.medChecks.some((c) => c.patientId === action.patientId && c.groupKey === g.key && c.status === 'confirmed'))
      if (!left.length) return state
      const at = `${state.today}T${nowTime()}`
      const by = actorOf(state)
      let next: AppState = {
        ...state,
        medChecks: [
          ...state.medChecks.filter((c) => !(c.patientId === action.patientId && !isNurseCheck(c.status) && left.some((g) => g.key === c.groupKey))),
          ...left.map((g) => ({ patientId: action.patientId, groupKey: g.key, status: 'confirmed' as const, note: '', by, at })),
        ],
        accessLog: [...state.accessLog, logEntry(state, action.patientId, `Confirmed med list (${groups.length} medications)`, 'Pharmacist check')],
      }
      for (const g of left) next = { ...next, tasks: closeTasks(next, `medcheck-${action.patientId}-${g.key}`) }
      return reducer(next, { type: 'mergeMedList', patientId: action.patientId })
    }

    case 'resolveDuplicate': {
      // Family doctor picks the right entry and dose for a drug listed twice. The merged list goes everywhere.
      const groups = reconcile(state.medications.filter((m) => m.patientId === action.patientId))
      const g = groups.find((x) => x.key === action.groupKey)
      const chosen = g?.entries.find((e) => e.id === action.medicationId)
      const dose = action.dose.trim()
      if (!g || !chosen || !dose) return state
      let next = reducer(state, { type: 'mergeMedList', patientId: action.patientId })
      next = {
        ...next,
        medLists: next.medLists.map((l) => (l.patientId !== action.patientId ? l : {
          ...l, items: l.items.map((i) => (i.medicationIds.includes(chosen.id) ? { ...i, dose, chosenName: chosen.nameAsWritten } : i)),
        })),
        tasks: closeTasks(next, `medcheck-${action.patientId}-${g.key}`),
      }
      const send = ['org-pharmacy', 'org-home-health'].map((id) => state.organizations.find((o) => o.id === id)?.name ?? id).join(' and ')
      return {
        ...next,
        accessLog: [...next.accessLog,
          logEntry(state, action.patientId, `Resolved duplicate: ${g.title}`, `Kept “${chosen.nameAsWritten}”, ${dose}`),
          logEntry(state, action.patientId, 'Sent updated med list', `To ${send}`, 'CareBridge'),
        ],
      }
    }

    case 'requestInfo': {
      const items = action.items.map((x) => x.trim()).filter(Boolean)
      const r = roleById(state.currentRole)
      if (!items.length || !r.organizationId) return state
      const id = newId('ir')
      const taskId = newId('t')
      const at = `${state.today}T${nowTime()}`
      return {
        ...state,
        infoRequests: [...state.infoRequests, {
          id, patientId: action.patientId, fromOrganizationId: r.organizationId, toOrganizationId: 'org-hospital',
          askedBy: `${r.person} (${r.orgName})`, askedAt: at, items, note: action.note.trim(), taskId,
          answer: null, answeredBy: null, answeredAt: null,
        }],
        // Due 1 business day after it's asked.
        tasks: [...state.tasks, {
          id: taskId, patientId: action.patientId, title: `Answer ${r.orgName}: ${items.join(', ').toLowerCase()}`,
          organizationId: 'org-hospital', owner: 'Hospital case manager', dueDate: addBusinessDays(state.today, 1),
          createdDate: state.today, completedDate: null, relatedId: id,
        }],
        accessLog: [...state.accessLog, logEntry(state, action.patientId, 'Requested info from the hospital', items.join(', '))],
      }
    }

    case 'answerInfoRequest': {
      const req = state.infoRequests.find((x) => x.id === action.requestId)
      const answer = action.answer.trim()
      if (!req || req.answeredAt || !answer) return state
      const at = `${state.today}T${nowTime()}`
      return {
        ...state,
        infoRequests: state.infoRequests.map((x) => (x.id === req.id ? { ...x, answer, answeredBy: actorOf(state), answeredAt: at } : x)),
        tasks: closeTasks(state, req.taskId),
        accessLog: [...state.accessLog, logEntry(state, req.patientId, `Answered info request: ${req.items.join(', ').toLowerCase()}`,
          `Reply sent to ${state.organizations.find((o) => o.id === req.fromOrganizationId)?.name ?? 'the agency'}`)],
      }
    }

    case 'requestDocument': {
      const apr = state.approvals.find((a) => a.id === action.approvalId)
      const org = state.organizations.find((o) => o.id === action.organizationId)
      const name = action.name.trim()
      if (!apr || apr.status !== 'pending' || !org || !name) return state
      // One open request per document.
      if (apr.documents.some((d) => d.name === name && d.requestTaskId && !state.tasks.find((t) => t.id === d.requestTaskId)?.completedDate)) return state
      const taskId = newId('t')
      const insurer = roleById(state.currentRole).orgName
      return {
        ...state,
        approvals: state.approvals.map((a) => (a.id !== apr.id ? a : {
          ...a, documents: [...a.documents.filter((d) => d.name !== name), { name, from: org.name, date: state.today, requestTaskId: taskId }],
        })),
        tasks: [...state.tasks, {
          id: taskId, patientId: apr.patientId, title: `Send ${name.toLowerCase()} to ${insurer} (${apr.item.toLowerCase()})`,
          organizationId: org.id, owner: OWNER_FOR[org.kind] ?? org.name, dueDate: addBusinessDays(state.today, 2),
          createdDate: state.today, completedDate: null, relatedId: `docreq-${apr.id}`,
        }],
        accessLog: [...state.accessLog, logEntry(state, apr.patientId, `Requested missing document: ${name}`, `From ${org.name}; decision clock waits for it`)],
      }
    }

    case 'confirmHome': {
      const v = state.visits.find((x) => x.id === action.visitId)
      if (!v || v.completedAt || v.homeConfirmedAt) return state
      const at = `${state.today}T${nowTime()}`
      return {
        ...state,
        visits: state.visits.map((x) => (x.id === v.id ? { ...x, homeConfirmedAt: at } : x)),
        tasks: closeTasks(state, `home-${v.id}`),
        accessLog: [...state.accessLog, logEntry(state, v.patientId, 'Confirmed someone will be home', `${v.what}, ${formatShort(v.at.slice(0, 10))}`)],
      }
    }

    case 'markNotificationsSeen': {
      const seen = new Set(state.seenNotifications)
      if (action.keys.every((k) => seen.has(k))) return state
      return { ...state, seenNotifications: [...seen, ...action.keys.filter((k) => !seen.has(k))] }
    }

    case 'advanceDay':
      // Record the day that just ended, then move the app date forward.
      return {
        ...state,
        history: [...state.history.filter((h) => h.date !== state.today), snapshotFor(state, state.today)].slice(-HISTORY_DAYS),
        today: addDays(state.today, 1),
      }

    case 'reset':
      // Fresh demo data; whoever is signed in stays signed in.
      return { ...createSeedState(), currentRole: state.currentRole, conciergeId: state.conciergeId }
  }
}

/**
 * The log is a chain in recording order, so new entries always go at the end.
 * Older reducer cases prepend; this moves any new entries to the end instead.
 */
/** One source of truth: an unsent referral's open task always names exactly what the record is missing. */
function syncReferralTasks(state: AppState): AppState {
  let changed = false
  const tasks = state.tasks.map((t) => {
    if (t.completedDate || !t.relatedId) return t
    const ref = state.referrals.find((r) => r.id === t.relatedId && !r.sentAt)
    if (!ref) return t
    const title = referralTaskTitle(ref)
    if (title === t.title) return t
    changed = true
    return { ...t, title }
  })
  return changed ? { ...state, tasks } : state
}

/**
 * The permissions config decides what each role may change, here as well as in the UI:
 * an action a role isn't granted, or on a patient it can't open, does nothing.
 */
const GATE: Partial<Record<Action['type'], ActionId>> = {
  setReferralPiece: 'editReferral', importFax: 'editReferral', linkFax: 'editReferral', createPatientFromFax: 'editReferral', sendReferral: 'editReferral',
  mergeMedList: 'markMedsChecked', confirmMedList: 'confirmMeds', completeTask: 'completeOwnTasks', markFirstVisit: 'markFirstVisit',
  signOrder: 'signOrders', declineOrder: 'signOrders', setVendorStatus: 'updateDelivery', confirmDelivery: 'updateDelivery',
  decideApproval: 'decideApprovals', sendFamilyMessage: 'textConcierge', messageConcierge: 'messageConcierge',
  flagProblem: 'flagProblem', resolveDuplicate: 'resolveDuplicates', requestInfo: 'requestInfo', answerInfoRequest: 'answerInfoRequests',
  requestDocument: 'requestDocuments', confirmHome: 'confirmHome',
}
/** Open to every role: switching role, looking up, logging views, sealing the log, and the demo controls. */
const UNGATED = new Set<Action['type']>(['setRole', 'recordLookup', 'logView', 'sealLog', 'markNotificationsSeen', 'advanceDay', 'reset'])

function patientOf(state: AppState, a: Action): string | null {
  if ('patientId' in a && typeof a.patientId === 'string') return a.patientId
  if ('referralId' in a) return state.referrals.find((r) => r.id === a.referralId)?.patientId ?? null
  if ('orderId' in a) return state.orders.find((o) => o.id === a.orderId)?.patientId ?? null
  if ('approvalId' in a) return state.approvals.find((x) => x.id === a.approvalId)?.patientId ?? null
  if ('taskId' in a) return state.tasks.find((t) => t.id === a.taskId)?.patientId ?? null
  if ('requestId' in a) return state.infoRequests.find((x) => x.id === a.requestId)?.patientId ?? null
  if ('visitId' in a) return state.visits.find((x) => x.id === a.visitId)?.patientId ?? null
  return null
}

/** Exported for scripts/check-permissions.tsx. */
export function allowed(state: AppState, action: Action): boolean {
  const role = state.currentRole
  if (role === 'concierge' || UNGATED.has(action.type)) return true
  // checkMed is two actions: the pharmacist confirms/flags, the nurse verifies/finds a mismatch.
  const needed = action.type === 'checkMed' ? (isNurseCheck(action.status) ? 'verifyMeds' : 'confirmMeds') : GATE[action.type]
  if (!needed || !canDo(role, needed)) return false
  // A fax that isn't linked yet has no patient; the hospital may still match it.
  const pid = patientOf(state, action)
  const patient = pid ? state.patients.find((p) => p.id === pid) : null
  if (pid && (!patient || !canOpenRecord(state, role, patient))) return false
  // Partners close only their own organization's tasks, never the concierge's follow-ups.
  if (action.type === 'completeTask') {
    const t = state.tasks.find((x) => x.id === action.taskId)
    return !!t && t.organizationId === roleById(role).organizationId && !isConciergeOwner(t.owner)
  }
  // The info request must be addressed to this organization.
  if (action.type === 'answerInfoRequest') {
    return state.infoRequests.find((x) => x.id === action.requestId)?.toOrganizationId === roleById(role).organizationId
  }
  return true
}

function chainOrdered(state: AppState, action: Action): AppState {
  if (!allowed(state, action)) return state
  const next = syncReferralTasks(reducer(state, action))
  if (action.type === 'reset' || next.accessLog === state.accessLog) return next
  const before = new Set(state.accessLog.map((e) => e.id))
  const kept = next.accessLog.filter((e) => before.has(e.id))
  const added = next.accessLog.filter((e) => !before.has(e.id))
  return { ...next, accessLog: [...kept, ...added] }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (parsed?.version === 18 && Array.isArray(parsed.tasks)) return parsed
    }
  } catch {
    // Storage blocked or corrupt: fall back to fresh demo data.
  }
  return createSeedState()
}

interface Store {
  state: AppState
  completeTask: (taskId: string, note?: string) => void
  reopenTask: (taskId: string) => void
  setReferralPiece: (referralId: string, piece: ReferralPiece, value: string) => void
  importFax: (referralId: string, faxText: string, parsed: FaxParseResult) => void
  linkFax: (faxId: string, patientId: string, reason: string) => void
  /** Returns the new patient's id. */
  createPatientFromFax: (faxId: string, reason: string) => string
  setIdentifierLinked: (patientId: string, kind: IdentifierKind, linked: boolean) => void
  setRole: (role: RoleId, conciergeId?: string) => void
  /** Concierge: open a record outside the caseload for 1 hour. Reason required; logged and reviewed. */
  grantEmergencyAccess: (patientId: string, reason: string) => void
  /** Every patient, ignoring the caseload. Only for search ("Not on your caseload") and access checks. */
  fullState: AppState
  /** Checks ID + date of birth + access, logs the attempt, and returns the patient id when it may be opened. */
  lookup: (id: string, dob: string) => string | null
  setCareAccess: (patientId: string, organizationId: string, active: boolean) => void
  setFamilyConsent: (patientId: string, on: boolean) => void
  signOrder: (orderId: string) => void
  declineOrder: (orderId: string, reason: string) => void
  setVendorStatus: (orderId: string, status: string, date?: ISODate) => void
  confirmDelivery: (orderId: string, date?: ISODate) => void
  decideApproval: (approvalId: string, approve: boolean, reason: string) => void
  checkMed: (patientId: string, groupKey: string, title: string, status: MedCheck['status'], note: string) => void
  markFirstVisit: (patientId: string, date?: ISODate) => void
  sendReferral: (referralId: string) => void
  addMedication: (patientId: string, name: string, dose: string) => void
  removeMedication: (medicationId: string) => void
  mergeMedList: (patientId: string) => void
  completeOrderStep: (orderId: string) => void
  escalateOrderStep: (orderId: string) => void
  sendFamilyMessage: (patientId: string, body: string) => void
  messageConcierge: (patientId: string, body: string) => void
  flagProblem: (patientId: string, note: string) => void
  confirmMedList: (patientId: string) => void
  resolveDuplicate: (patientId: string, groupKey: string, medicationId: string, dose: string) => void
  requestInfo: (patientId: string, items: string[], note: string) => void
  answerInfoRequest: (requestId: string, answer: string) => void
  requestDocument: (approvalId: string, name: string, organizationId: string) => void
  confirmHome: (visitId: string) => void
  replyToFamily: (patientId: string, body: string) => void
  logView: (patientId: string, action: string, actor?: string) => void
  tamperLog: (patientId?: string) => void
  markNotificationsSeen: (keys: string[]) => void
  escalateTask: (taskId: string) => void
  sendOrgMessage: (patientId: string, organizationId: string, body: string) => void
  /** Returns the new patient's id. */
  createPatient: (input: NewPatientInput) => string
  advanceDay: () => void
  reset: () => void
}

function newPatientId(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'patient'
  return `pt-${slug}-${Math.random().toString(36).slice(2, 6)}`
}

const StoreContext = createContext<Store | null>(null)

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(chainOrdered, undefined, load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Private mode or quota: the demo still works, it just won't persist.
    }
  }, [state])

  // Seal (hash) any new log entries. Web Crypto is async, so this runs after each change.
  useEffect(() => {
    if (!cryptoAvailable() || state.accessLog.every((e) => e.hash)) return
    let cancelled = false
    sealChain(state.accessLog).then((seals) => { if (!cancelled) dispatch({ type: 'sealLog', seals }) })
    return () => { cancelled = true }
  }, [state.accessLog])

  const store = useMemo<Store>(() => ({
    state,
    completeTask: (taskId, note) => dispatch({ type: 'completeTask', taskId, note }),
    reopenTask: (taskId) => dispatch({ type: 'reopenTask', taskId }),
    setReferralPiece: (referralId, piece, value) => dispatch({ type: 'setReferralPiece', referralId, piece, value }),
    importFax: (referralId, faxText, parsed) => dispatch({ type: 'importFax', referralId, faxText, parsed }),
    linkFax: (faxId, patientId, reason) => dispatch({ type: 'linkFax', faxId, patientId, reason }),
    createPatientFromFax: (faxId, reason) => {
      const id = newPatientId(readFaxIdentity(state.faxInbox.find((f) => f.id === faxId)?.text ?? '').name ?? 'patient')
      dispatch({ type: 'createPatientFromFax', faxId, id, reason })
      return id
    },
    setIdentifierLinked: (patientId, kind, linked) => dispatch({ type: 'setIdentifierLinked', patientId, kind, linked }),
    setRole: (role, conciergeId) => dispatch({ type: 'setRole', role, conciergeId }),
    grantEmergencyAccess: (patientId, reason) => dispatch({ type: 'grantEmergencyAccess', patientId, reason }),
    fullState: state,
    lookup: (id, dob) => {
      const result = lookupPatient(state, state.currentRole, id, dob)
      dispatch({ type: 'recordLookup', enteredId: id, result })
      return result.ok ? result.patient.id : null
    },
    setCareAccess: (patientId, organizationId, active) => dispatch({ type: 'setCareAccess', patientId, organizationId, active }),
    setFamilyConsent: (patientId, on) => dispatch({ type: 'setFamilyConsent', patientId, on }),
    signOrder: (orderId) => dispatch({ type: 'signOrder', orderId }),
    declineOrder: (orderId, reason) => dispatch({ type: 'declineOrder', orderId, reason }),
    setVendorStatus: (orderId, status, date) => dispatch({ type: 'setVendorStatus', orderId, status, date }),
    confirmDelivery: (orderId, date) => dispatch({ type: 'confirmDelivery', orderId, date }),
    decideApproval: (approvalId, approve, reason) => dispatch({ type: 'decideApproval', approvalId, approve, reason }),
    checkMed: (patientId, groupKey, title, status, note) => dispatch({ type: 'checkMed', patientId, groupKey, title, status, note }),
    markFirstVisit: (patientId, date) => dispatch({ type: 'markFirstVisit', patientId, date }),
    sendReferral: (referralId) => dispatch({ type: 'sendReferral', referralId }),
    addMedication: (patientId, name, dose) => dispatch({ type: 'addMedication', patientId, name, dose }),
    removeMedication: (medicationId) => dispatch({ type: 'removeMedication', medicationId }),
    mergeMedList: (patientId) => dispatch({ type: 'mergeMedList', patientId }),
    completeOrderStep: (orderId) => dispatch({ type: 'completeOrderStep', orderId }),
    escalateOrderStep: (orderId) => dispatch({ type: 'escalateOrderStep', orderId }),
    sendFamilyMessage: (patientId, body) => dispatch({ type: 'sendFamilyMessage', patientId, body }),
    messageConcierge: (patientId, body) => dispatch({ type: 'messageConcierge', patientId, body }),
    flagProblem: (patientId, note) => dispatch({ type: 'flagProblem', patientId, note }),
    confirmMedList: (patientId) => dispatch({ type: 'confirmMedList', patientId }),
    resolveDuplicate: (patientId, groupKey, medicationId, dose) => dispatch({ type: 'resolveDuplicate', patientId, groupKey, medicationId, dose }),
    requestInfo: (patientId, items, note) => dispatch({ type: 'requestInfo', patientId, items, note }),
    answerInfoRequest: (requestId, answer) => dispatch({ type: 'answerInfoRequest', requestId, answer }),
    requestDocument: (approvalId, name, organizationId) => dispatch({ type: 'requestDocument', approvalId, name, organizationId }),
    confirmHome: (visitId) => dispatch({ type: 'confirmHome', visitId }),
    replyToFamily: (patientId, body) => dispatch({ type: 'replyToFamily', patientId, body }),
    logView: (patientId, action, actor = actorOf(state)) => dispatch({ type: 'logView', patientId, action, actor }),
    tamperLog: (patientId) => dispatch({ type: 'tamperLog', patientId }),
    markNotificationsSeen: (keys) => dispatch({ type: 'markNotificationsSeen', keys }),
    escalateTask: (taskId) => dispatch({ type: 'escalateTask', taskId }),
    sendOrgMessage: (patientId, organizationId, body) => dispatch({ type: 'sendOrgMessage', patientId, organizationId, body }),
    createPatient: (input) => {
      const id = newPatientId(input.name)
      dispatch({ type: 'createPatient', id, input })
      return id
    },
    advanceDay: () => dispatch({ type: 'advanceDay' }),
    reset: () => dispatch({ type: 'reset' }),
  }), [state])

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

/** Patients to add to the concierge's view beyond the caseload: an emergency-access record while it's open. */
const ScopeContext = createContext<readonly string[]>([])
export function ScopeProvider({ extra, children }: { extra: readonly string[]; children: ReactNode }) {
  return <ScopeContext.Provider value={extra}>{children}</ScopeContext.Provider>
}

/** The store. For the concierge, `state` holds only their caseload (see store/caseload.ts). */
export function useAppStore(): Store {
  const store = useContext(StoreContext)
  const extra = useContext(ScopeContext)
  if (!store) throw new Error('useAppStore must be used inside <AppStoreProvider>')
  return useMemo(
    () => (store.state.currentRole === 'concierge' ? { ...store, state: caseloadState(store.state, extra) } : store),
    [store, extra],
  )
}

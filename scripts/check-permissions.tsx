/**
 * Permission check: renders every stakeholder view for every patient that role may open and fails if
 * anything outside lib/permissions.ts shows up: a section it isn't granted, a button for an action it
 * doesn't have, an editable field, or clinical data a role must not see. Then checks that the store
 * refuses actions a role isn't granted.
 *
 *   npm run check:permissions
 */
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../src/components/Toast'
import { createSeedState } from '../src/data/seed'
import { allowedSections, canDo, canOpenRecord, ROLES, SECTIONS, sectionLabel, type ActionId } from '../src/lib/permissions'
import { StakeholderView } from '../src/pages/StakeholderView'
import { allowed, AppStoreProvider, type Action } from '../src/store/AppStore'
import type { AppState, RoleId } from '../src/types'

/** The buttons each action adds to a page. Anything else that isn't a disclosure is a leak. */
const BUTTONS: Record<Exclude<ActionId, 'manageWorkspace'>, string[]> = {
  editReferral: ['Import faxed referral', 'Send to agency', 'Sent', 'Fax imported', 'Insert med list from hospital record', 'Insert checked med list'],
  markMedsChecked: ['Mark med list checked'],
  verifyMeds: ['Verified', 'Mismatch'],
  confirmMeds: ['Confirm', 'Flag conflict', 'Confirm med list'],
  completeOwnTasks: ['Mark done', 'Confirm fit', 'Mark sent', 'Mark resolved'],
  markFirstVisit: ['Mark first visit complete'],
  signOrders: ['Sign order', 'Decline'],
  resolveDuplicates: ['Resolve duplicate'],
  updateDelivery: ['Mark fitting scheduled', 'Mark out for delivery', 'Mark delivered'],
  decideApprovals: ['Approve', 'Deny'],
  requestDocuments: ['Request missing document'],
  answerInfoRequests: ['Answer info request', 'Answer'],
  requestInfo: ['Request info from hospital'],
  confirmHome: ["Confirm I'll be home"],
  textConcierge: ['Send', 'Message concierge'],
  messageConcierge: ['Message concierge'],
  flagProblem: ['Flag a problem'],
}
/** Section titles as they render, to spot a section that isn't granted. */
const h2 = (t: string) => new RegExp(`<h2[^>]*>${t}</h2>`)
const TITLES: Record<string, RegExp> = {
  discharge: h2('Discharge info'), referral: h2('Home health referral'), meds: h2('Med list'), orders: h2('Orders'),
  signatures: h2('Orders to sign'), agencyTasks: h2('Agency tasks'), visits: h2('(Visits|Upcoming visits)'),
  equipment: h2('Equipment orders'), approvals: h2('Approval requests'), careTeam: h2('Care team'), messages: h2('(Messages|Text the concierge)'),
  whoLooked: h2('Who looked at [^<]+'), infoRequests: h2('Questions (to the hospital|from the agency)'),
}
const DRUGS = /metoprolol|atorvastatin|clopidogrel|lisinopril|furosemide|metformin|toprol|lipitor|plavix|zestril|lasix|glucophage|apixaban/i
/** What must never reach a role, beyond what its sections imply. */
const FORBIDDEN: Partial<Record<RoleId, RegExp[]>> = {
  equipment_vendor: [DRUGS, /stroke|heart failure|diabetes|diagnosis/i, /Allergies/],
  insurance_reviewer: [DRUGS],
  family_member: [DRUGS, /Flagged a conflict|Confirmed .* on the med list/],
  hospital_cm: [/>Confirm<|Flag conflict/],
}

// Server rendering warns about layout effects; they don't affect what renders.
const quiet = console.error
console.error = (...args: unknown[]) => { if (!String(args[0]).includes('useLayoutEffect')) quiet(...args) }

const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').trim()
let failures = 0
const fail = (msg: string) => { failures++; console.log(`  ✗ ${msg}`) }

function render(state: AppState, patientId: string): string {
  const store: Record<string, string> = { 'carebridge.state': JSON.stringify(state) }
  ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: () => {} }
  return renderToString(
    <AppStoreProvider><ToastProvider>
      <MemoryRouter initialEntries={[`/view/${patientId}`]}>
        <Routes><Route path="/view/:patientId" element={<StakeholderView />} /></Routes>
      </MemoryRouter>
    </ToastProvider></AppStoreProvider>,
  )
}

for (const role of ROLES.filter((r) => r.id !== 'concierge')) {
  const seed = createSeedState()
  const allowedButtons = new Set((Object.keys(BUTTONS) as (keyof typeof BUTTONS)[]).filter((a) => canDo(role.id, a)).flatMap((a) => BUTTONS[a]))
  const sections = allowedSections(role.id)
  console.log(`\n${role.label} (${role.person}) · sections: ${sections.map(sectionLabel).join(', ')}`)

  for (const p of seed.patients) {
    if (!canOpenRecord(seed, role.id, p)) { console.log(`  · ${p.name}: not on the care team (lookup refused)`); continue }
    const html = render({ ...seed, currentRole: role.id, unlocked: { [role.id]: [p.id] } }, p.id)
    // Every view opens with the hero: what needs you, a calm "nothing", or (family) the text box.
    if (!/aria-label="Needs you"|Nothing needs you right now|aria-label="Text the concierge"/.test(html)) fail(`${p.name}: no hero card`)
    if (!html.includes('You see only what your role needs. This view is logged.')) fail(`${p.name}: no access note`)
    if (html.includes('You can see:')) fail(`${p.name}: the old "You can see" banner is back`)

    for (const s of SECTIONS) {
      const shown = TITLES[s.id].test(html)
      // The equipment card's own order title also matches "orders"; only flag sections that truly aren't granted.
      if (shown && !sections.includes(s.id) && !(s.id === 'orders' && sections.includes('equipment'))) fail(`${p.name}: shows ${s.label}, not granted`)
    }

    const buttons = [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)]
      .filter(([, attrs]) => !/aria-expanded|data-nav/.test(attrs)) // disclosures and "N more" picks, not actions
      .map(([, , inner]) => text(inner))
    const extra = buttons.filter((b) => !allowedButtons.has(b))
    if (extra.length) fail(`${p.name}: buttons outside its actions: ${[...new Set(extra)].join(', ')}`)

    const fields = (html.match(/<textarea/g) ?? []).length + (html.match(/<input(?![^>]*type="radio")/g) ?? []).length
    // Only actions that take typed input may put a field on the page before anything is clicked.
    const typing = (['editReferral', 'textConcierge', 'markFirstVisit', 'updateDelivery'] as ActionId[]).some((a) => canDo(role.id, a))
    if (fields && !typing) fail(`${p.name}: ${fields} editable field(s) rendered`)
    if (/<select/.test(html) && !canDo(role.id, 'updateDelivery')) fail(`${p.name}: a select rendered`)

    for (const re of FORBIDDEN[role.id] ?? []) {
      const m = text(html).match(re)
      if (m) fail(`${p.name}: shows forbidden content ${re} (“…${text(html).slice(Math.max(0, m.index! - 40), m.index! + 40)}…”)`)
    }
    console.log(`  ✓ ${p.name}: ${[...new Set(buttons)].join(', ') || 'no actions'}`)
  }
}

// The store enforces the same config: an action a role isn't granted does nothing.
console.log('\nStore actions')
const STORE_CASES: [RoleId, Action, boolean][] = [
  ['family_doctor', { type: 'signOrder', orderId: 'ord-john-wheelchair' }, true],
  ['equipment_vendor', { type: 'signOrder', orderId: 'ord-john-wheelchair' }, false],
  ['home_health_nurse', { type: 'completeTask', taskId: 't-07' }, true],
  ['home_health_nurse', { type: 'completeTask', taskId: 't-03' }, false], // a pharmacy task
  ['home_health_nurse', { type: 'setReferralPiece', referralId: 'ref-john', piece: 'homeHelper', value: 'x' }, false],
  ['hospital_cm', { type: 'setReferralPiece', referralId: 'ref-john', piece: 'homeHelper', value: 'x' }, true],
  ['pharmacist', { type: 'decideApproval', approvalId: 'apr-luis-wound', approve: true, reason: 'x' }, false],
  ['insurance_reviewer', { type: 'decideApproval', approvalId: 'apr-luis-wound', approve: true, reason: 'x' }, true],
  ['equipment_vendor', { type: 'confirmDelivery', orderId: 'ord-luis-supplies' }, true],
  ['family_member', { type: 'sendFamilyMessage', patientId: 'pt-luis', body: 'hi' }, false], // no consent for Luis
  ['family_member', { type: 'setCareAccess', patientId: 'pt-john', organizationId: 'org-pharmacy', active: false }, false],
  ['equipment_vendor', { type: 'messageConcierge', patientId: 'pt-john', body: 'hi' }, true],
  ['family_member', { type: 'messageConcierge', patientId: 'pt-john', body: 'hi' }, false],
  ['family_member', { type: 'flagProblem', patientId: 'pt-john', note: 'hi' }, true],
  ['hospital_cm', { type: 'completeTask', taskId: 't-08' }, true],
  ['hospital_cm', { type: 'answerInfoRequest', requestId: 'ir-luis-1', answer: 'x' }, true],
  ['home_health_nurse', { type: 'answerInfoRequest', requestId: 'ir-luis-1', answer: 'x' }, false],
  ['home_health_nurse', { type: 'requestInfo', patientId: 'pt-john', items: ['Discharge summary'], note: '' }, true],
  ['family_doctor', { type: 'requestInfo', patientId: 'pt-john', items: ['Discharge summary'], note: '' }, false],
  ['home_health_nurse', { type: 'checkMed', patientId: 'pt-john', groupKey: 'x', title: 'x', status: 'verified', note: '' }, true],
  ['home_health_nurse', { type: 'checkMed', patientId: 'pt-john', groupKey: 'x', title: 'x', status: 'confirmed', note: '' }, false],
  ['pharmacist', { type: 'checkMed', patientId: 'pt-john', groupKey: 'x', title: 'x', status: 'verified', note: '' }, false],
  ['pharmacist', { type: 'confirmMedList', patientId: 'pt-john' }, true],
  ['family_doctor', { type: 'resolveDuplicate', patientId: 'pt-john', groupKey: 'x', medicationId: 'x', dose: 'x' }, true],
  ['pharmacist', { type: 'resolveDuplicate', patientId: 'pt-john', groupKey: 'x', medicationId: 'x', dose: 'x' }, false],
  ['insurance_reviewer', { type: 'requestDocument', approvalId: 'apr-luis-wound', name: 'Discharge summary', organizationId: 'org-hospital' }, true],
  ['equipment_vendor', { type: 'requestDocument', approvalId: 'apr-luis-wound', name: 'Discharge summary', organizationId: 'org-hospital' }, false],
  ['family_member', { type: 'confirmHome', visitId: 'v-1' }, true],
  ['home_health_nurse', { type: 'confirmHome', visitId: 'v-1' }, false],
]
for (const [role, action, expected] of STORE_CASES) {
  const got = allowed({ ...createSeedState(), currentRole: role }, action)
  if (got !== expected) fail(`${role} ${action.type}: expected ${expected ? 'allowed' : 'refused'}`)
  else console.log(`  ✓ ${role} ${action.type}: ${got ? 'allowed' : 'refused'}`)
}

console.log(failures ? `\n${failures} permission problem(s).` : '\nAll roles render only what lib/permissions.ts allows.')
process.exit(failures ? 1 : 0)

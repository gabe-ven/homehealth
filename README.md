# CareBridge

A working prototype for UC Davis MGT 120 (Team 6, home health care).

CareBridge gives one care concierge ownership of a patient's information from hospital discharge to home, across the 9 organizations that each hold a piece of the record: hospital, family doctor, pharmacy, home health agency, therapists, equipment vendor, insurance plan, county caregiver program and family. The core is one shared task list where every open item has an owner, a due date and a status.

It targets the root cause from our research: **nobody owns or measures the handoff between organizations.**

> **Prototype. Demo data only.** There is no backend, login or real patient information. All people and records are made up.

## Setup

Requires Node.js 18 or later.

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```bash
npm run build      # type-check, then build to dist/
npm run preview    # serve the production build locally
npm run typecheck
```

## Demo controls (top bar)

- **Simulate +1 day** moves the app date forward one day. Task status is recomputed from the due date: red overdue, amber due within 2 days, green on track.
- **Reset demo** restores the original demo data and the start date (Mon, Dec 7, 2026).
- App state is saved to the browser's localStorage, so a refresh keeps your changes until you reset.

## Project structure

```
src/
  types/        Typed data model (Patient, Organization, Task, Referral, Medication, Order, OrderStep, Message, AccessLogEntry)
  data/seed.ts  Demo data: John Smith plus 2 made-up patients, 12 open tasks
  store/        App state (React context + reducer, persisted to localStorage), selectors, search
  lib/          Date math (UTC calendar dates), task status rules, referral rules, fax parser,
                drug name dictionary (12 drugs) and med reconciliation
  components/   Layout shell, sidebar, top bar, shared UI
  pages/        One file per screen
legacy/         Earlier single-file click-through demo, kept for reference
```

## Build status

| Screen | Status |
|---|---|
| Today (work queue) | Done |
| Patients list + New patient form | Done |
| Patient record: header, 9-organization status row, tabs | Done |
| Referral tab (fax import, 4 required pieces, send) | Done |
| Access log tab (SHA-256 hash chain, Verify log) | Done |
| Med list tab (3 sources, reconcile, merge, add by any name) | Done |
| Orders tab (4-step wheelchair order, due dates, mark complete, escalate) | Done |
| Family tab (thread, reply, response times) | Done |
| Metrics (4 live metrics, overdue list, by patient) | Done |
| Family App (phone view, triage, who looked at the record) | Done |

## Signature features

- **Handoff map** (top of every patient page): an SVG swimlane chart with one lane per organization and a time axis from discharge. Every task or handoff is a node (navy done, amber waiting, red overdue with a slow pulse) and curved links show work passing between organizations. Hover for owner, due date and status; click to open the related tab. The blue Today line moves with **Simulate +1 day**. Built from live data in `src/lib/handoffMap.ts`.
- **Morning briefing** (top of Today): the 3 most urgent items, ranked from live data (urgent family texts always included, then most overdue). Each button really performs the action: Reply, Escalate, Send referral, Merge med list. Ranking lives in `src/lib/actions.ts`.
- **Assist (demo)** (button on each patient): a right-side drawer with a 3-line case summary, the suggested next step and a draft message with Copy and Send. It is rule-based on the record (`src/lib/assist.ts`); no AI service is called.
- **Chained access log**: entries shown as linked blocks. **Verify chain** re-hashes from the top and turns each link green; **Tamper (demo)** edits one old block so it and every block after it turn red.
- **Command palette**: ⌘K / Ctrl+K to jump to patients and tasks or run Simulate +1 day, Reset demo, Open Family App and Verify log.
- **Metrics sparklines**: each metric is recomputed "as of" each of the last 8 app days from the same data, so the lines grow as you simulate days.

Design: Geist and Geist Mono (bundled, works offline), framer-motion for short (150–250 ms) transitions, lucide-react icons and cmdk for the palette.

## How med reconciliation works

`src/lib/drugDictionary.ts` maps 12 common drugs to their brand, generic and pharmacy-label names (for example Toprol XL = metoprolol succinate ER = METOPROLOL SUCC ER). Matching ignores case, strength (25 mg) and dose form (tab). The longest matching name wins, so metoprolol succinate and metoprolol tartrate stay separate, and a bare "metoprolol" is reported as ambiguous instead of guessed. A drug listed twice in one source is flagged as a possible double dose. The dictionary is demo reference data and holds no drug codes.

## How orders work

Each order step has a number of allowed days. Due dates are computed from the order date: step N is due on the order date plus the allowed days of steps 1 to N (`src/lib/orders.ts`). The step that owns the order turns amber within 2 days of its due date and red once it passes, so **Simulate +1 day** moves it along. **Mark complete** finishes the step, hands the order to the next organization and closes any Today task tracking that step. **Escalate** adds a follow-up task for the concierge to Today, due the next day.

## How family messages work

The family texts from the **Family App** page (a phone-sized view). Each message is triaged by keyword as it arrives (`src/lib/triage.ts`):

- **Urgent:** dizzy, fall, chest pain, confused, can't breathe (plus close variants such as "fell", "dizziness", "short of breath"). Adds a reply task to Today with a 24-hour deadline.
- **Routine:** refill, appointment, question.
- **Not sorted:** no keyword matched.

The concierge replies from the patient's **Family** tab. A reply answers every waiting message, records how long each one waited and closes their Today tasks. Urgent deadlines use the app date plus the real clock time, so they turn red the minute they pass.

## Access log

Every view and change adds an entry (time, who, action). Entries form one chain in the order they were recorded: each stores the previous entry's hash, and its own hash is SHA-256 over that plus its fields, computed with the browser's Web Crypto API (`src/lib/hashChain.ts`). **Verify log** re-hashes the whole chain and reports "Log intact" or the first entry that no longer matches. The tab has a demo link that edits an old entry without re-hashing it, to show a break. Web Crypto needs https or localhost.

This is tamper-evident, not tamper-proof: someone who can rewrite the whole chain in the browser could re-hash it. A real system would anchor the latest hash somewhere the concierge cannot edit.

## Metrics

Calculated live from app data (`src/lib/metrics.ts`):

- **Referrals sent complete the first time:** of sent referrals, the share with all 4 pieces on the first send.
- **Tasks closed within 2 business days:** closed tasks plus open tasks already past 2 business days are counted; open tasks still inside the window are not yet counted.
- **Family texts answered within 24 hours:** answered texts plus unanswered texts already older than 24 hours.
- **Overdue tasks right now:** a count.

## Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Vercel detects Vite. Keep the defaults: build command `npm run build`, output directory `dist`.
4. Deploy.

`vercel.json` rewrites every path to `index.html`, so links like `/patients/pt-john` work on refresh.

Or from the command line: `npx vercel` (preview) and `npx vercel --prod`.

import { Bell, CalendarPlus, Check, ChevronDown, FlaskConical, LogOut, Menu, RotateCcw, Search } from 'lucide-react'
import { Logo } from './Logo'
import { Link, useNavigate } from 'react-router-dom'
import { conciergeById, roleById, ROLES } from '../lib/permissions'
import { useSession } from '../store/Session'
import { dueLabelOf, taskStatusOf } from '../lib/status'
import { openTaskRows } from '../store/selectors'
import { StatusDot } from './ui'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { formatLong } from '../lib/date'
import { useAppStore } from '../store/AppStore'
import { useSearch } from '../store/SearchContext'
import { useToast } from './Toast'
import { Kbd } from './ui'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export function TopBar({ onOpenPalette, onOpenNav }: { onOpenPalette: () => void; onOpenNav: () => void }) {
  const { query, setQuery } = useSearch()
  const { state } = useAppStore()
  const concierge = state.currentRole === 'concierge'

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-white/90 px-3 backdrop-blur-sm sm:gap-3 sm:px-6 xl:px-8">
      <button type="button" onClick={onOpenNav} aria-label="Open menu"
        className="grid size-9 shrink-0 place-items-center rounded-lg text-d-navy hover:bg-panel lg:hidden"><Menu size={20} aria-hidden /></button>
      <Link to="/" className={`shrink-0 lg:hidden ${concierge ? 'hidden sm:block' : ''}`} aria-label="Home"><Logo size={22} /></Link>
      {concierge && <>
      <label className="relative hidden min-w-40 max-w-sm flex-1 md:block">
        <span className="sr-only">Search</span>
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-subtle" aria-hidden />
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter this page"
          className="h-8 w-full rounded-md border bg-white pl-8 pr-3 placeholder:text-subtle focus:border-accent focus:outline-none"
        />
      </label>
      <button type="button" onClick={onOpenPalette}
        aria-label="Jump to (command palette)"
        className="hidden h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border bg-white px-2.5 text-sm text-muted hover:text-ink md:inline-flex">
        <Search size={15} className="md:hidden" aria-hidden /><span className="md:hidden">Search</span>
        <span className="hidden lg:inline">Jump to…</span><span className="hidden gap-0.5 md:flex"><Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd><Kbd>K</Kbd></span>
      </button>
      </>}

      <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="hidden whitespace-nowrap rounded-full bg-panel px-2.5 py-0.5 text-[12px] font-medium text-muted ring-1 ring-line md:inline">Prototype</span>
        <DemoMenu />
        {concierge && <Notifications />}
        <UserMenu />
      </div>
    </header>
  )
}

const initials = (name: string) => name.replace(/^Dr\. /, '').split(/[ ,]+/).slice(0, 2).map((w) => w[0]).join('')

/**
 * The signed-in user and role, with Sign out. Signed in for real, the role is fixed by the organization login.
 * Demo sign-ins only: "Demo: view as…" switches between every role.
 */
function UserMenu() {
  const { state, setRole } = useAppStore()
  const { session, signOut } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const role = roleById(state.currentRole)
  const concierge = state.currentRole === 'concierge' ? conciergeById(state.conciergeId) : null
  const person = concierge?.person ?? role.person
  const demo = session?.method === 'demo'
  const accounts = ROLES.map((r) => ({ key: r.id, role: r.id, title: r.label, sub: `${r.person} · ${r.orgName}` }))
  const isMe = (a: (typeof accounts)[number]) => a.role === state.currentRole

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div ref={root} className="relative sm:ml-1 sm:border-l sm:pl-4">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Signed in as ${person}. User menu`}
        className="flex items-center gap-2.5 rounded-lg py-1 pl-1 pr-2 text-left hover:bg-panel">
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-d-blue-soft text-[12px] font-bold text-d-blue">{initials(person)}</span>
        <span className="hidden leading-tight lg:block">
          <span className="block whitespace-nowrap text-sm font-medium">{person}</span>
          <span className="block whitespace-nowrap text-[12px] text-muted">{concierge ? 'Concierge · CareBridge' : `${role.label} · ${role.orgName}`}</span>
        </span>
        <ChevronDown size={14} className="hidden text-subtle sm:block" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}
            className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-1.5rem)] rounded-md border bg-white p-1.5 shadow-[var(--shadow-float)]">
            <div className="px-2.5 pb-2 pt-1">
              <p className="text-sm font-semibold text-navy">{person}</p>
              <p className="text-[12px] text-muted">{concierge ? 'Concierge · CareBridge' : `${role.label} · ${role.orgName}`}</p>
              <p className="mt-1 truncate text-[12px] text-muted">
                {demo ? 'Demo sign-in · no password, not signed out when idle'
                  : `Signed in as ${session?.email} · ${session?.method === 'sso' ? 'organization SSO' : 'password + two-factor code'}`}
              </p>
            </div>
            {demo ? (
              <div className="border-t pt-1.5">
                <p className="px-2.5 pb-1 text-[12px] font-medium text-navy">Demo: view as…</p>
                <p className="px-2.5 pb-1.5 text-[12px] text-muted">Demo only. In CareBridge, your role comes from your verified organization login and can't be changed.</p>
                {accounts.map((a) => (
                  <button key={a.key} type="button" role="menuitemradio" aria-checked={isMe(a)}
                    onClick={() => { setRole(a.role); setOpen(false); navigate('/') }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-panel">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{a.title}</span>
                      <span className="block truncate text-[12px] text-muted">{a.sub}</span>
                    </span>
                    {isMe(a) && <Check size={15} className="shrink-0 text-accent" aria-hidden />}
                  </button>
                ))}
              </div>
            ) : (
              <p className="border-t px-2.5 py-2 text-[12px] text-muted">Your role comes from your organization login. To work as someone else, sign out.</p>
            )}
            <div className="border-t pt-1.5">
              <button type="button" role="menuitem" onClick={() => { setOpen(false); signOut(); navigate('/login', { replace: true }) }}
                className="flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm font-medium text-ink hover:bg-panel">
                <LogOut size={15} className="text-muted" aria-hidden />Sign out
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Simulate +1 day, Reset demo and the app date. */
function DemoMenu() {
  const { state, advanceDay, reset } = useAppStore()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const item = 'flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm hover:bg-panel'

  return (
    <div ref={root} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border bg-white px-2.5 text-sm text-ink hover:bg-panel">
        <FlaskConical size={15} strokeWidth={1.75} aria-hidden />
        <span className="hidden sm:inline">Demo</span>
        <span className="hidden text-[12px] tabular-nums text-muted xl:inline">· {formatLong(state.today).replace(/, \d{4}$/, '')}</span>
        <ChevronDown size={14} className="text-subtle" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}
            className="absolute right-0 top-10 z-40 w-64 max-w-[calc(100vw-1.5rem)] rounded-md border bg-white p-1.5 shadow-[var(--shadow-float)]">
            <div className="px-2.5 pb-2 pt-1.5">
              <p className="text-[12px] text-muted">App date</p>
              <p className="num font-medium">{formatLong(state.today)}</p>
            </div>
            <div className="border-t pt-1.5">
              <button type="button" role="menuitem" className={item} onClick={advanceDay}>
                <CalendarPlus size={15} strokeWidth={1.75} className="text-muted" aria-hidden />Simulate +1 day
              </button>
              <button type="button" role="menuitem" className={item} onClick={() => { reset(); setOpen(false); toast('Demo data reset.') }}>
                <RotateCcw size={15} strokeWidth={1.75} className="text-muted" aria-hidden />Reset demo
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Bell: urgent family texts and overdue tasks. The badge counts the ones not yet seen. */
function Notifications() {
  const { state, markNotificationsSeen } = useAppStore()
  const items = [
    ...state.messages.filter((m) => m.direction === 'from_family' && m.triage === 'urgent' && !m.answeredAt).map((m) => {
      const p = state.patients.find((x) => x.id === m.patientId)
      const t = state.tasks.find((x) => x.relatedId === m.id && !x.completedDate)
      return { key: `text:${m.id}`, title: `Urgent text: “${m.body}”`, sub: `${m.author} · ${p?.name ?? ''}`, to: `/patients/${m.patientId}/family`, status: t ? taskStatusOf(t, state.today) : 'due_soon' as const }
    }),
    // Possible unauthorized lookups always show, overdue or not.
    ...openTaskRows(state).filter((r) => r.task.relatedId?.startsWith('unusual-')).map((r) => (
      { key: `unusual:${r.task.id}`, title: 'Possible unauthorized lookup', sub: `${r.patient.name} · ${dueLabelOf(r.task, state.today)}`, to: `/patients/${r.patient.id}/log`, status: 'overdue' as const })),
    // Partners flagging a problem (urgent) or messaging Maria from their view.
    ...openTaskRows(state).filter((r) => r.task.relatedId?.startsWith('flag-')).map((r) => (
      { key: `flag:${r.task.id}`, title: r.task.title, sub: `${r.patient.name} · ${dueLabelOf(r.task, state.today)}`, to: `/patients/${r.patient.id}`, status: 'overdue' as const })),
    ...openTaskRows(state).filter((r) => r.task.relatedId?.startsWith('note-') && r.status !== 'overdue').map((r) => (
      { key: `note:${r.task.id}`, title: r.task.title, sub: `${r.patient.name} · ${dueLabelOf(r.task, state.today)}`, to: `/patients/${r.patient.id}`, status: r.status })),
    ...openTaskRows(state).filter((r) => r.status === 'overdue' && !/^(unusual|flag)-/.test(r.task.relatedId ?? '')).map((r) => (
      { key: `overdue:${r.task.id}`, title: r.task.title, sub: `${r.patient.name} · ${dueLabelOf(r.task, state.today)}`, to: `/patients/${r.patient.id}`, status: 'overdue' as const })),
  ]
  const seen = new Set(state.seenNotifications)
  const unread = items.filter((i) => !seen.has(i.key)).length
  const [open, setOpen] = useState(false)
  const [unreadAtOpen, setUnreadAtOpen] = useState<Set<string>>(new Set())
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const toggle = () => {
    if (!open) {
      setUnreadAtOpen(new Set(items.filter((i) => !seen.has(i.key)).map((i) => i.key)))
      markNotificationsSeen(items.map((i) => i.key))
    }
    setOpen(!open)
  }
  const tip = 'Unread notifications: new urgent family texts and tasks that became overdue since you last opened this'

  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={`Notifications: ${unread} unread`} title={tip} aria-expanded={open} onClick={toggle}
        className="relative grid size-8 place-items-center rounded-lg border bg-white text-d-navy hover:bg-panel">
        <Bell size={16} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#E5484D] px-1 text-[10.5px] font-bold text-white ring-2 ring-white">{unread}</span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}
            className="fixed inset-x-3 top-14 z-40 rounded-xl border sm:absolute sm:inset-x-auto sm:right-0 sm:top-10 sm:w-80 bg-white p-1.5 shadow-[var(--shadow-float)]">
            <p className="px-2.5 pb-1.5 pt-1 text-[12px] font-semibold text-d-muted">Urgent texts, access alerts and overdue tasks</p>
            {items.map((i) => (
              <Link key={i.key} to={i.to} onClick={() => setOpen(false)} className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-d-bg">
                <StatusDot status={i.status} className="mt-1.5" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-d-navy">{i.title}</span>
                  <span className="block truncate text-[12px] text-d-muted">{i.sub}</span>
                </span>
                {unreadAtOpen.has(i.key) && <span className="mt-1 shrink-0 rounded-full bg-d-blue-soft px-1.5 text-[10.5px] font-semibold text-d-blue">New</span>}
              </Link>
            ))}
            {!items.length && <p className="px-2.5 py-3 text-sm text-d-muted">Nothing urgent or overdue.</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

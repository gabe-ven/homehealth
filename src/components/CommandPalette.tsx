import { Command } from 'cmdk'
import { AnimatePresence, motion } from 'framer-motion'
import { Building2, CalendarPlus, ChartColumn, CircleCheck, Inbox, Lock, RotateCcw, ShieldCheck, Smartphone, User, Users } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { verifyChain } from '../lib/hashChain'
import { useAppStore } from '../store/AppStore'
import { openTaskRows } from '../store/selectors'
import { useToast } from './Toast'
import { Kbd, StatusDot } from './ui'

/** ⌘K / Ctrl+K: jump to patients and tasks, or run demo actions. */
export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const { state, fullState, advanceDay, reset } = useAppStore()
  // Patients not on this caseload (unassigned): findable, but they open to "Not on your caseload".
  const others = fullState.patients.filter((p) => !state.patients.some((x) => x.id === p.id))
  const navigate = useNavigate()
  const { toast } = useToast()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!open) }
      if (e.key === 'Escape' && open) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  const run = (fn: () => void) => () => { setOpen(false); fn() }
  const tasks = openTaskRows(state)

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/10 px-4 pt-[14vh]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15, ease: 'easeOut' }} className="w-full max-w-[600px]">
            <Command label="Command palette" loop
              className="overflow-hidden rounded-md border bg-white shadow-[var(--shadow-float)]">
              <Command.Input autoFocus placeholder="Search patients, tasks and actions…"
                className="h-12 w-full border-b px-4 text-[15px] outline-none placeholder:text-subtle" />
              <Command.List className="max-h-[380px] overflow-y-auto p-1.5">
                <Command.Empty className="px-3 py-6 text-center text-sm text-muted">No results.</Command.Empty>

                <Group heading="Actions">
                  <Item icon={<CalendarPlus size={15} />} onSelect={run(advanceDay)} hint="Demo">Simulate +1 day</Item>
                  <Item icon={<RotateCcw size={15} />} onSelect={run(() => { reset(); toast('Demo data reset.') })} hint="Demo">Reset demo</Item>
                  <Item icon={<ShieldCheck size={15} />} onSelect={run(async () => {
                    const r = await verifyChain(state.accessLog)
                    toast(r.ok ? `Log intact: all ${r.count} blocks verified.` : `Chain broken at block ${r.index + 1}: ${r.problem}`)
                  })}>Verify log</Item>
                  <Item icon={<Smartphone size={15} />} onSelect={run(() => navigate('/family'))}>Open Family App</Item>
                  <Item icon={<Inbox size={15} />} onSelect={run(() => navigate('/'))}>Go to Today</Item>
                  <Item icon={<Users size={15} />} onSelect={run(() => navigate('/patients'))}>Go to Patients</Item>
                  <Item icon={<ChartColumn size={15} />} onSelect={run(() => navigate('/metrics'))}>Go to Metrics</Item>
                  <Item icon={<Building2 size={15} />} onSelect={run(() => navigate('/partners'))}>Go to Partners</Item>
                </Group>

                <Group heading="Patients">
                  {state.patients.map((p) => (
                    <Item key={p.id} value={`patient ${p.name} ${p.condition}`} icon={<User size={15} />}
                      onSelect={run(() => navigate(`/patients/${p.id}`))} hint={`${p.age}`}>{p.name}</Item>
                  ))}
                </Group>

                {others.length > 0 && (
                  <Group heading="Not on your caseload">
                    {others.map((p) => (
                      <Item key={p.id} value={`patient ${p.name} ${p.cbId}`} icon={<Lock size={15} />}
                        onSelect={run(() => navigate(`/patients/${p.id}`))} hint="Not on your caseload">{p.name}</Item>
                    ))}
                  </Group>
                )}

                <Group heading="Open tasks">
                  {tasks.map(({ task, patient, status }) => (
                    <Item key={task.id} value={`task ${task.title} ${patient.name}`} icon={<StatusDot status={status} className="mx-[3.5px]" />}
                      onSelect={run(() => navigate(`/patients/${patient.id}`))} hint={patient.name}>{task.title}</Item>
                  ))}
                </Group>
              </Command.List>
              <div className="flex items-center gap-3 border-t bg-panel px-3 py-2 text-[12px] text-muted">
                <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
                <span className="flex items-center gap-1"><Kbd>↵</Kbd> open</span>
                <span className="flex items-center gap-1"><Kbd>esc</Kbd> close</span>
                <span className="ml-auto flex items-center gap-1"><CircleCheck size={12} />{tasks.length} open tasks</span>
              </div>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group heading={heading}
      className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.04em] [&_[cmdk-group-heading]]:text-subtle">
      {children}
    </Command.Group>
  )
}

function Item({ children, icon, hint, onSelect, value }: { children: ReactNode; icon: ReactNode; hint?: string; onSelect: () => void; value?: string }) {
  return (
    <Command.Item value={value} onSelect={onSelect}
      className="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-ink data-[selected=true]:bg-tint data-[selected=true]:text-navy">
      <span className="text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="shrink-0 truncate text-[12px] text-subtle">{hint}</span>}
    </Command.Item>
  )
}

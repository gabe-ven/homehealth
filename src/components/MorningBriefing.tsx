import { AnimatePresence, motion } from 'framer-motion'
import { conciergeById } from '../lib/permissions'
import { ArrowRight, CircleCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { briefing } from '../lib/actions'
import { useAppStore } from '../store/AppStore'
import { useRunAction } from './useRunAction'
import { AnimatedNumber, Button, StatusDot } from './ui'

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** The 3 most urgent items across all patients, each with a one-click action that really runs. */
export function MorningBriefing() {
  const { state } = useAppStore()
  const run = useRunAction()
  const items = briefing(state)

  return (
    <section aria-label="Morning briefing" className="card p-6">
      <h2 className="text-[17px] font-bold tracking-tight text-d-navy">
        {greeting()}, {conciergeById(state.conciergeId).person.split(' ')[0]}.{' '}
        {items.length
          ? <><AnimatedNumber value={items.length} /> {items.length === 1 ? 'thing needs' : 'things need'} you today.</>
          : 'Nothing needs you right now.'}
      </h2>
      <p className="mt-0.5 text-[13px] text-d-muted">Ranked from live data: urgent family texts first, then the most overdue. Each button really does it.</p>

      <ul className="mt-4 grid gap-2 xl:grid-cols-3">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.li
              key={item.key} layout
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="flex min-w-0 items-center gap-3 rounded-xl bg-d-bg px-4 py-3"
            >
              <StatusDot status={item.status} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-medium leading-snug" title={item.title}>{item.title}</p>
                <p className="truncate text-[13px] text-muted">
                  <Link to={`/patients/${item.patient.id}`} className="text-ink hover:text-accent">{item.patient.name}</Link>
                  <span className={item.status === 'overdue' ? 'text-bad' : ''}> · {item.why}</span>
                </p>
              </div>
              <Button variant="primary" onClick={() => run(item)} className="shrink-0 rounded-lg border-d-blue bg-d-blue hover:bg-[#3249c2]">
                {item.actionLabel}{item.action.type === 'openReferral' && <ArrowRight size={14} aria-hidden />}
              </Button>
            </motion.li>
          ))}
        </AnimatePresence>
        {!items.length && (
          <li className="flex items-center gap-2 rounded-xl bg-d-bg px-4 py-3 text-sm text-d-muted xl:col-span-3"><CircleCheck size={16} className="text-ok" />Every handoff is on track.</li>
        )}
      </ul>
    </section>
  )
}

import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { formatShort, plural } from '../lib/date'
import { taskStatusOf } from '../lib/status'
import { useAppStore } from '../store/AppStore'
import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { useToast } from './Toast'
import { TopBar } from './TopBar'

export function Layout() {
  const location = useLocation()
  const { state } = useAppStore()
  const [paletteOpen, setPaletteOpen] = useState(false)

  // Re-render every 30 s so deadlines measured in hours (urgent replies) turn red on time.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000)
    return () => clearInterval(id)
  }, [])

  // One page = top-level section (a patient's tabs share a page), so tab switches don't fade.
  const pageKey = location.pathname.split('/').slice(0, 3).join('/')

  return (
    <div className="grid min-h-screen grid-cols-[232px_minmax(0,1fr)]">
      <Sidebar />
      <div className={`min-w-0 ${location.pathname === '/' ? 'bg-d-bg' : location.pathname.startsWith('/view/') ? 'bg-[#F6F8FB]' : 'bg-white'}`}>
        <TopBar onOpenPalette={() => setPaletteOpen(true)} />
        <motion.main key={pageKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }}
          className="mx-auto max-w-[1440px] px-8 pb-20 pt-8">
          <Outlet />
        </motion.main>
      </div>
      {/* The palette lists every patient, so only the concierge gets it. */}
      {state.currentRole === 'concierge' && <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />}
      {/* Counts overdue tasks across every patient: concierge only. */}
      {state.currentRole === 'concierge' && <DayChangeToast />}
    </div>
  )
}

/** After "Simulate +1 day", says what changed: how many tasks just became overdue. */
function DayChangeToast() {
  const { state } = useAppStore()
  const { toast } = useToast()
  const overdueIds = () => new Set(state.tasks.filter((t) => !t.completedDate && taskStatusOf(t, state.today) === 'overdue').map((t) => t.id))
  const prev = useRef({ today: state.today, overdue: overdueIds() })

  useEffect(() => {
    const now = overdueIds()
    if (state.today > prev.current.today) {
      const fresh = [...now].filter((id) => !prev.current.overdue.has(id)).length
      toast(`Now ${formatShort(state.today)} · ${fresh ? `${plural(fresh, 'task')} became overdue` : 'nothing new is overdue'}`)
    }
    prev.current = { today: state.today, overdue: now }
  }, [state.today]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

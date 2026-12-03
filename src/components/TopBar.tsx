import { CalendarPlus, ChevronDown, FlaskConical, RotateCcw, Search } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { formatLong } from '../lib/date'
import { useAppStore } from '../store/AppStore'
import { useSearch } from '../store/SearchContext'
import { useToast } from './Toast'
import { Kbd } from './ui'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export function TopBar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { query, setQuery } = useSearch()

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-white/90 px-6 backdrop-blur-sm xl:px-8">
      <label className="relative min-w-40 flex-1 max-w-sm">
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
        className="inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border bg-white px-2.5 text-sm text-muted hover:text-ink">
        <span className="hidden lg:inline">Jump to…</span><span className="flex gap-0.5"><Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd><Kbd>K</Kbd></span>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-3">
        <span className="hidden whitespace-nowrap rounded-full bg-panel px-2.5 py-0.5 text-[12px] font-medium text-muted ring-1 ring-line md:inline">Prototype</span>
        <DemoMenu />
        <div className="ml-1 flex items-center gap-2.5 border-l pl-4">
          <span aria-hidden className="grid size-7 place-items-center rounded-full bg-navy text-[11px] font-semibold text-white">ML</span>
          <span className="hidden whitespace-nowrap text-sm font-medium lg:inline">Maria Lopez</span>
        </div>
      </div>
    </header>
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
        Demo
        <span className="hidden text-[12px] tabular-nums text-muted xl:inline">· {formatLong(state.today).replace(/, \d{4}$/, '')}</span>
        <ChevronDown size={14} className="text-subtle" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}
            className="absolute right-0 top-10 z-40 w-64 rounded-md border bg-white p-1.5 shadow-[var(--shadow-float)]">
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

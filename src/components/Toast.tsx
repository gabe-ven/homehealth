import { AnimatePresence, motion } from 'framer-motion'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

interface ToastItem { id: number; message: ReactNode; action?: { label: string; run: () => void } }
interface ToastApi { toast: (message: ReactNode, action?: ToastItem['action']) => void }

const ToastContext = createContext<ToastApi | null>(null)

/** Small toasts at the bottom centre. Each lasts 5 s; an action (e.g. Undo) dismisses it. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(1)

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), [])
  const toast = useCallback<ToastApi['toast']>((message, action) => {
    const id = next.current++
    setItems((xs) => [...xs.slice(-2), { id, message, action }])
    setTimeout(() => dismiss(id), 5000)
  }, [dismiss])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id} role="status" layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="pointer-events-auto flex max-w-lg items-center gap-4 rounded-md bg-ink px-4 py-2.5 text-sm text-white shadow-[var(--shadow-float)]"
            >
              <span className="min-w-0 truncate">{t.message}</span>
              {t.action && (
                <button type="button" onClick={() => { t.action!.run(); dismiss(t.id) }}
                  className="shrink-0 rounded px-1.5 font-medium text-[#93C5FD] hover:text-white">
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const t = useContext(ToastContext)
  if (!t) throw new Error('useToast must be used inside <ToastProvider>')
  return t
}

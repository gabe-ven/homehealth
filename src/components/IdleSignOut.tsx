import { useEffect, useRef, useState } from 'react'
import { IDLE_MINUTES } from '../lib/permissions'
import { useSession } from '../store/Session'
import { Button } from './ui'

const WARN_SECONDS = 60
const EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'wheel'] as const

/**
 * Ends a signed-in session after 15 minutes without activity, with a 1-minute warning first.
 * Off for "Continue as demo user", so it can't interrupt a presentation.
 */
export function IdleSignOut() {
  const { session, signOut } = useSession()
  const enabled = !!session && session.method !== 'demo'
  const last = useRef(Date.now())
  const [left, setLeft] = useState<number | null>(null) // seconds left while the warning shows
  const warning = left !== null
  const warningRef = useRef(false)
  warningRef.current = warning
  const signOutRef = useRef(signOut)
  signOutRef.current = signOut

  useEffect(() => {
    if (!enabled) return
    last.current = Date.now()
    // While the warning is up, only "Stay signed in" counts: a stray mouse move shouldn't hide it.
    const onActivity = () => { if (!warningRef.current) last.current = Date.now() }
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }))
    const tick = window.setInterval(() => {
      const idle = (Date.now() - last.current) / 1000
      const limit = IDLE_MINUTES * 60
      if (idle >= limit) { setLeft(null); signOutRef.current(`Signed out after ${IDLE_MINUTES} minutes without activity. Sign in again to continue.`) }
      else if (idle >= limit - WARN_SECONDS) setLeft(Math.ceil(limit - idle))
      else setLeft(null)
    }, 1000)
    return () => { EVENTS.forEach((e) => window.removeEventListener(e, onActivity)); window.clearInterval(tick) }
  }, [enabled])

  if (!enabled || !warning) return null
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/20 px-4" role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-body">
      <div className="w-full max-w-sm rounded-2xl border bg-white p-6 shadow-[var(--shadow-float)]">
        <h2 id="idle-title" className="text-base font-semibold text-ink">Still there?</h2>
        <p id="idle-body" className="mt-1 text-sm text-muted">
          For patient privacy you'll be signed out in <b className="num font-semibold text-bad">{left}</b> {left === 1 ? 'second' : 'seconds'}.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => signOut()}>Sign out now</Button>
          <Button variant="primary" autoFocus onClick={() => { last.current = Date.now(); setLeft(null) }}>Stay signed in</Button>
        </div>
      </div>
    </div>
  )
}

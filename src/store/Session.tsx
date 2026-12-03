import { createContext, useContext, useState, type ReactNode } from 'react'

/**
 * Who is signed in. Prototype only: nothing is sent anywhere and no password is kept.
 * In CareBridge the role would come from the verified organization login, not from the app.
 */
export interface Session {
  method: 'password' | 'sso' | 'demo'
  /** Null for the demo skip. */
  email: string | null
}

const KEY = 'carebridge.session'
interface SessionApi {
  session: Session | null
  signIn: (s: Session) => void
  /** `notice` is shown on the sign-in screen, e.g. why the session ended. */
  signOut: (notice?: string) => void
  notice: string | null
}
const Ctx = createContext<SessionApi | null>(null)

function load(): Session | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(load)
  const [notice, setNotice] = useState<string | null>(null)
  const save = (s: Session | null) => {
    setSession(s)
    try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY) } catch { /* private mode */ }
  }
  return (
    <Ctx.Provider value={{ session, notice, signIn: (s) => { setNotice(null); save(s) }, signOut: (n) => { setNotice(n ?? null); save(null) } }}>
      {children}
    </Ctx.Provider>
  )
}

export function useSession(): SessionApi {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSession must be used inside <SessionProvider>')
  return s
}

import { ArrowLeft, Building2, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Logo } from '../components/Logo'
import { Button } from '../components/ui'
import { CONCIERGES, ROLES, type Role } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'
import { useSession, type Session } from '../store/Session'

const input = 'h-9 w-full rounded-md border bg-white px-3 font-normal focus:border-accent focus:outline-none'

/** The made-up demo accounts: one per role. Maria Lopez is the only concierge. */
const DEMO_ACCOUNTS = ROLES
const accountFor = (email: string): Role | null => DEMO_ACCOUNTS.find((r) => r.email === email.trim().toLowerCase()) ?? null
const randomCode = () => String(Math.floor(100000 + Math.random() * 900000))

/**
 * One sign-in for every role, the concierge included. Two ways in:
 * - Type a demo account's email: password (or SSO), then a two-factor code. Concierges always take the code;
 *   partners skip it with their own SSO. Prototype: nothing is sent or checked, and the code is pre-filled.
 * - One click on a demo account below the form: signs in directly, no password or code.
 */
export function LoginPage() {
  const { setRole } = useAppStore()
  const { signIn, notice } = useSession()
  const [step, setStep] = useState<'credentials' | 'code'>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ role: Role; method: Session['method'] } | null>(null)

  const enter = (role: Role, method: Session['method']) => {
    setRole(role.id, role.id === 'concierge' ? CONCIERGES[0].id : undefined)
    signIn({ method, email: role.email })
  }

  const start = (method: 'password' | 'sso') => (e?: FormEvent) => {
    e?.preventDefault()
    const role = accountFor(email)
    if (!role) { setError('Not a demo account. Pick one below.'); return }
    if (method === 'password' && !password) { setError('Enter your password.'); return }
    setError(null)
    setPassword('') // never kept past this step
    // Concierges see every patient on their caseload, so their sign-in always needs the second factor.
    if (role.id !== 'concierge' && method === 'sso') { enter(role, method); return }
    setPending({ role, method })
    setCode(randomCode()) // demo mode: pre-filled
    setStep('code')
  }

  const verify = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code.'); return }
    enter(pending!.role, pending!.method)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-d-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Logo size={32} /></div>
        {notice && <p role="status" className="mb-4 rounded-lg border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-ink">{notice}</p>}
        <div className="overflow-hidden card">
          {step === 'credentials' ? (
            <form onSubmit={start('password')} noValidate aria-label="Sign in">
              <header className="border-b px-6 py-5">
                <h1 className="text-xl font-semibold tracking-tight text-navy">Sign in</h1>
                <p className="mt-1 text-sm text-muted">With your organization account. Your role comes from your organization.</p>
              </header>
              <div className="grid gap-4 px-6 py-5">
                <Field label="Organization email">
                  <input type="email" value={email} autoFocus autoComplete="username" aria-invalid={!!error} aria-describedby={error ? 'login-error' : undefined}
                    onChange={(e) => { setEmail(e.target.value); setError(null) }}
                    placeholder="name@yourorganization.example" className={`${input} ${error ? 'border-bad' : ''}`} />
                </Field>
                <Field label="Password">
                  <input type="password" value={password} autoComplete="current-password" onChange={(e) => { setPassword(e.target.value); setError(null) }} className={input} />
                </Field>
                {error && <p id="login-error" role="alert" className="text-sm text-bad">{error}</p>}
                <Button type="submit" variant="primary" className="h-9 w-full">Sign in</Button>
                <div className="flex items-center gap-3 text-[12px] text-subtle"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
                <Button onClick={() => start('sso')()} className="h-9 w-full">
                  <Building2 size={15} aria-hidden />Sign in with your organization (SSO)
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={verify} noValidate aria-label="Two-factor code">
              <header className="border-b px-6 py-5">
                <button type="button" onClick={() => { setStep('credentials'); setCode(''); setError(null) }}
                  className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink"><ArrowLeft size={14} aria-hidden />Back</button>
                <h1 className="text-xl font-semibold tracking-tight text-navy">Two-factor code</h1>
                <p className="mt-1 text-sm text-muted">
                  {pending?.method === 'sso' ? `Signed in through ${pending.role.orgName}. ` : ''}
                  Enter the 6-digit code from your authenticator app.
                </p>
              </header>
              <div className="grid gap-4 px-6 py-5">
                <p className="flex items-start gap-2 rounded-md bg-tint px-3 py-2 text-[13px]">
                  <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                  <span>
                    Verified member of <b className="font-semibold">{pending?.role.orgName}</b>. You'll sign in as {pending?.role.person}, {pending?.role.label}.
                    {pending?.role.id === 'concierge' && ' Concierge accounts always need this code.'}
                  </span>
                </p>
                <Field label="Two-factor code">
                  <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} autoFocus aria-describedby="code-hint"
                    onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(null) }} placeholder="123456" className={`${input} num tracking-[0.3em]`} />
                  <span id="code-hint" className="text-[12px] font-normal text-muted">Demo: any 6 digits work.</span>
                </Field>
                {error && <p role="alert" className="text-sm text-bad">{error}</p>}
                <Button type="submit" variant="primary" className="h-9 w-full">Verify</Button>
              </div>
            </form>
          )}
          <footer className="border-t bg-panel px-6 py-3 text-[12px] text-muted">
            Prototype: nothing is sent or checked. Demo sign-ins aren't signed out when idle.{' '}
            <button type="button" onClick={() => enter(DEMO_ACCOUNTS[0], 'demo')} className="font-medium text-accent hover:underline">
              Continue as demo user
            </button>
          </footer>
        </div>

        <section className="mt-6" aria-labelledby="demo-accounts">
          <h2 id="demo-accounts" className="px-1 text-[12px] font-medium uppercase tracking-[0.04em] text-muted">Demo accounts · made up · one click, no password</h2>
          <ul className="mt-2 grid gap-1.5">
            {DEMO_ACCOUNTS.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => enter(r, 'demo')}
                  className="flex w-full items-center justify-between gap-3 rounded-md border bg-white px-3 py-2 text-left hover:border-accent focus-visible:border-accent">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{r.person.split(',')[0]} · {r.label}</span>
                    <span className="mono block truncate text-[12px] text-muted">{r.email}</span>
                  </span>
                  <span aria-hidden className="shrink-0 text-[12px] font-medium text-accent">Sign in</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>
}

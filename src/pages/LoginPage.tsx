import { ArrowLeft, Building2, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Logo } from '../components/Logo'
import { Button } from '../components/ui'
import { roleForEmail, ROLES, type Role } from '../lib/permissions'
import { useAppStore } from '../store/AppStore'
import { useSession, type Session } from '../store/Session'

const input = 'h-9 w-full rounded-md border bg-white px-3 font-normal focus:border-accent focus:outline-none'

/**
 * Sign in before the app: organization email + password, or the organization's single sign-on,
 * then a two-factor code. The email's organization decides the role. Prototype: nothing is sent,
 * checked or stored, and "Continue as demo user" skips it.
 */
export function LoginPage() {
  const { setRole } = useAppStore()
  const { signIn } = useSession()
  const [step, setStep] = useState<'credentials' | 'code'>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ role: Role; method: Session['method'] } | null>(null)

  const start = (method: 'password' | 'sso') => (e?: FormEvent) => {
    e?.preventDefault()
    const role = roleForEmail(email)
    if (!role) { setError('Use the email your organization gave you. Its organization must be a CareBridge partner.'); return }
    if (method === 'password' && !password) { setError('Enter your password.'); return }
    setError(null)
    setPassword('') // never kept past this step
    setPending({ role, method })
    setStep('code')
  }

  const verify = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code.'); return }
    setRole(pending!.role.id)
    signIn({ method: pending!.method, email: email.trim().toLowerCase() })
  }

  return (
    <div className="grid min-h-screen place-items-center bg-d-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Logo size={32} /></div>
        <div className="overflow-hidden card">
          {step === 'credentials' ? (
            <form onSubmit={start('password')} noValidate aria-label="Sign in">
              <header className="border-b px-6 py-5">
                <h1 className="text-xl font-semibold tracking-tight text-navy">Sign in</h1>
                <p className="mt-1 text-sm text-muted">With your organization account. Your role comes from your organization.</p>
              </header>
              <div className="grid gap-4 px-6 py-5">
                <Field label="Organization email">
                  <input type="email" value={email} autoFocus autoComplete="username" onChange={(e) => { setEmail(e.target.value); setError(null) }}
                    placeholder="name@yourorganization.example" className={input} />
                </Field>
                <Field label="Password">
                  <input type="password" value={password} autoComplete="current-password" onChange={(e) => { setPassword(e.target.value); setError(null) }} className={input} />
                </Field>
                {error && <p role="alert" className="text-sm text-bad">{error}</p>}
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
                  <span>Verified member of <b className="font-semibold">{pending?.role.orgName}</b>. You'll sign in as {pending?.role.label}.</span>
                </p>
                <Field label="Two-factor code">
                  <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} autoFocus
                    onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(null) }} placeholder="123456" className={`${input} num tracking-[0.3em]`} />
                </Field>
                {error && <p role="alert" className="text-sm text-bad">{error}</p>}
                <Button type="submit" variant="primary" className="h-9 w-full">Verify</Button>
              </div>
            </form>
          )}
          <footer className="border-t bg-panel px-6 py-3 text-[12px] text-muted">
            Prototype: nothing is sent or checked. Any password and any 6-digit code work.{' '}
            <button type="button" onClick={() => signIn({ method: 'demo', email: null })} className="font-medium text-accent hover:underline">
              Continue as demo user
            </button>
          </footer>
        </div>

        <details className="mt-4 px-1 text-[12px] text-muted">
          <summary className="cursor-pointer font-medium uppercase tracking-[0.04em]">Demo accounts · made up</summary>
          <ul className="mt-2 grid gap-1">
            {ROLES.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => { setEmail(r.email); setError(null) }} className="text-left hover:text-ink">
                  <span className="mono">{r.email}</span> · {r.label}
                </button>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>
}

import { motion } from 'framer-motion'
import { Link2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatShort, formatTime } from '../../lib/date'
import { cryptoAvailable, shortHash, verifyChain, type VerifyResult } from '../../lib/hashChain'
import { useAppStore } from '../../store/AppStore'
import type { Patient } from '../../types'
import { Button, Tag } from '../ui'

type BlockState = 'idle' | 'ok' | 'bad'

/**
 * The access log as a chain of blocks, oldest at the top. Each block holds the previous block's hash,
 * so "Verify chain" can re-hash from the top and show exactly where a chain breaks.
 */
export function AccessLogTab({ patient }: { patient: Patient }) {
  const { state, tamperLog } = useAppStore()
  const chain = state.accessLog
  const blocks = chain.map((e, i) => ({ e, index: i })).filter((b) => b.e.patientId === patient.id)
  const unsealed = chain.some((e) => !e.hash)

  const [result, setResult] = useState<VerifyResult | null>(null)
  const [checked, setChecked] = useState(0) // how many blocks the animation has reached
  const [running, setRunning] = useState(false)
  const timer = useRef<number>()
  const verifyAfterTamper = useRef(false)

  // A new entry means the last check no longer covers the whole chain.
  useEffect(() => { if (!running) { setResult(null); setChecked(0) } }, [chain.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => window.clearInterval(timer.current), [])

  const verify = async () => {
    window.clearInterval(timer.current)
    setRunning(true)
    setChecked(0)
    const r = await verifyChain(chain)
    setResult(r)
    const n = blocks.length
    const ms = Math.min(90, Math.max(35, 900 / Math.max(1, n)))
    let k = 0
    timer.current = window.setInterval(() => {
      k += 1
      setChecked(k)
      if (k >= n) { window.clearInterval(timer.current); setRunning(false) }
    }, ms)
  }

  // Tamper, then re-verify once the edited entry is in state.
  useEffect(() => {
    if (verifyAfterTamper.current) { verifyAfterTamper.current = false; verify() }
  }, [chain]) // eslint-disable-line react-hooks/exhaustive-deps
  const tamper = () => { verifyAfterTamper.current = true; tamperLog(patient.id) }

  const brokenAt = result && !result.ok ? result.index : Infinity
  const firstBadBlock = blocks.findIndex((b) => b.index >= brokenAt)
  const stateOf = (i: number, index: number): BlockState =>
    !result || i >= checked ? 'idle' : index < brokenAt ? 'ok' : 'bad'
  const done = result && !running && checked >= blocks.length

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <ol aria-label="Access log chain" className="relative">
        {blocks.map(({ e, index }, i) => {
          const s = stateOf(i, index)
          const linkState = i > 0 ? stateOf(i, index) : 'idle'
          return (
            <li key={e.id}>
              {i > 0 && (
                <div aria-hidden className="ml-7 flex h-6 items-center">
                  <span className={`h-full w-px transition-colors duration-200 ${linkState === 'ok' ? 'bg-ok' : linkState === 'bad' ? 'bg-bad' : 'bg-line-strong'}`} />
                  <Link2 size={12} className={`-ml-[6.5px] rotate-90 bg-white transition-colors duration-200 ${linkState === 'ok' ? 'text-ok' : linkState === 'bad' ? 'text-bad' : 'text-subtle'}`} />
                </div>
              )}
              <motion.div
                layout="position"
                className={`relative rounded-md border px-4 py-3 transition-colors duration-200 ${
                  e.kind === 'emergency' ? 'border-l-4 border-bad/40 border-l-bad bg-[#FEF5F5]' : 'bg-white'} ${
                  s === 'ok' ? 'border-ok/40' : s === 'bad' ? 'border-bad/50 bg-[#FEF5F5]' : ''}`}
              >
                {s === 'bad' && i === firstBadBlock && (
                  <span className="absolute -top-2.5 right-3 rounded bg-bad px-1.5 text-[11px] font-medium leading-5 text-white">Chain broken here</span>
                )}
                <div className="flex items-center gap-3">
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full border text-[11px] mono transition-colors duration-200 ${
                    s === 'ok' ? 'border-ok text-ok' : s === 'bad' ? 'border-bad text-bad' : 'text-muted'}`}>{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm" title={`${e.action} · ${e.reason}`}>
                      <span className="font-medium">{e.actor}</span> <span className="text-muted">·</span> {e.action}
                    </p>
                    {e.kind === 'emergency' && <p className="text-[12px] text-bad">{e.reason}</p>}
                    <p className="flex flex-wrap items-center gap-x-3 text-[12px] text-muted">
                      <span className="num">{formatShort(e.at.slice(0, 10))} · {formatTime(e.at.slice(11))}</span>
                      <span className="mono" title={`hash ${e.hash ?? 'pending'}\nprev ${e.prevHash ?? 'pending'}`}>
                        {shortHash(e.hash, 10)} <span className="text-subtle">← {shortHash(e.prevHash, 6)}</span>
                      </span>
                    </p>
                  </div>
                  <Tag tone={e.kind === 'view' ? 'gray' : e.kind === 'emergency' ? 'bad' : 'navy'}>{e.kind === 'view' ? 'View' : e.kind === 'emergency' ? 'Emergency access' : 'Change'}</Tag>
                </div>
              </motion.div>
            </li>
          )
        })}
        {!blocks.length && <li className="rounded-md border px-4 py-8 text-center text-muted">No entries yet.</li>}
      </ol>

      <aside className="self-start rounded-md border bg-white p-4 xl:sticky xl:top-20">
        <h2 className="text-sm font-semibold text-navy">Tamper-evident log</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Every view and change is a block. Each block stores the SHA-256 hash of the one before it, so editing any past
          block breaks every link after it. One chain covers the whole app; {blocks.length} of its {chain.length} blocks are about {patient.name}.
        </p>

        <div className="mt-4 flex gap-2">
          <Button variant="primary" onClick={verify} disabled={running || unsealed || !cryptoAvailable()}>
            {running ? 'Verifying…' : 'Verify chain'}
          </Button>
          <Button onClick={tamper} disabled={running || unsealed}>Tamper (demo)</Button>
        </div>

        <div className="mt-4 min-h-12 text-[13px]" role="status">
          {!cryptoAvailable() && <p className="text-warn">Hashing needs https or localhost.</p>}
          {running && <p className="text-muted">Checking block <span className="num">{Math.min(checked + 1, blocks.length)}</span> of <span className="num">{blocks.length}</span>…</p>}
          {done && result.ok && (
            <p className="flex items-start gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-ok" />
              <span><b className="font-semibold">Log intact.</b> All <span className="num">{result.count}</span> blocks re-hashed; every link matches.</span></p>
          )}
          {done && !result.ok && (
            <p className="flex items-start gap-2"><ShieldAlert size={16} className="mt-0.5 shrink-0 text-bad" />
              <span><b className="font-semibold text-bad">Chain broken at block <span className="num">{result.index + 1}</span>.</b> {result.problem} Every block after it can't be trusted.</span></p>
          )}
        </div>
        <p className="mt-3 border-t pt-3 text-[12px] text-muted">Tamper quietly edits an old block without re-hashing it. Reset demo restores the log.</p>
      </aside>
    </div>
  )
}

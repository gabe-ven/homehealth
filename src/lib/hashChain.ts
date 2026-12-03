import type { AccessLogEntry } from '../types'

/**
 * Tamper-evident access log.
 *
 * Entries form one chain in the order they were recorded. Each entry's hash is
 * SHA-256 over the previous entry's hash plus this entry's own fields, so changing
 * any recorded entry breaks its hash and every link after it.
 * Uses the browser's Web Crypto API (crypto.subtle), which needs https or localhost.
 */

export const GENESIS_HASH = '0'.repeat(64)

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle
}

/** The exact text that gets hashed for an entry. Field order is fixed. */
function payload(e: AccessLogEntry, prevHash: string): string {
  return JSON.stringify([prevHash, e.id, e.patientId, e.at, e.actor, e.action, e.reason, e.kind])
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type Seal = { prevHash: string; hash: string }

/** Hash every unsealed entry, in order, chaining from the last sealed one. */
export async function sealChain(entries: AccessLogEntry[]): Promise<Record<string, Seal>> {
  const seals: Record<string, Seal> = {}
  let prev = GENESIS_HASH
  for (const e of entries) {
    if (e.hash) { prev = e.hash; continue }
    const hash = await sha256Hex(payload(e, prev))
    seals[e.id] = { prevHash: prev, hash }
    prev = hash
  }
  return seals
}

export type VerifyResult =
  | { ok: true; count: number }
  | { ok: false; count: number; index: number; entryId: string; problem: string }

/** Re-hash the whole chain from the start and compare with what was stored. */
export async function verifyChain(entries: AccessLogEntry[]): Promise<VerifyResult> {
  let prev = GENESIS_HASH
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    const fail = (problem: string): VerifyResult => ({ ok: false, count: entries.length, index: i, entryId: e.id, problem })
    if (!e.hash || !e.prevHash) return fail('This entry has not been sealed yet.')
    if (e.prevHash !== prev) return fail('Its link to the previous entry does not match.')
    if ((await sha256Hex(payload(e, prev))) !== e.hash) return fail('Its content changed after it was recorded.')
    prev = e.hash
  }
  return { ok: true, count: entries.length }
}

export const shortHash = (h: string | null, n = 10) => (h ? `${h.slice(0, n)}…` : 'sealing…')

import type { ISODate } from '../types'

// All dates are calendar dates handled in UTC, so the app timeline never shifts with the viewer's time zone.
const DAY_MS = 86_400_000

function toUtc(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(toUtc(date) + days * DAY_MS)
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS)
}

const short = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const long = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** "Mon, Dec 7" */
export function formatShort(date: ISODate): string {
  return short.format(toUtc(date))
}

/** "Mon, Dec 7, 2026" */
export function formatLong(date: ISODate): string {
  return long.format(toUtc(date))
}

/** "09:14" -> "9:14 AM" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** "2026-12-07T09:14" -> "Mon, Dec 7, 2026 · 9:14 AM" */
export function formatDateTime(at: string): string {
  const [date, time] = at.split('T')
  return `${formatLong(date)} · ${formatTime(time)}`
}

/** The real clock time, "HH:mm". Paired with the app date for timestamps. */
export function clockTime(): string {
  const n = new Date()
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`
}

function atToUtc(at: string): number {
  const [date, time = '00:00'] = at.split('T')
  const [h, m] = time.split(':').map(Number)
  return toUtc(date) + (h * 60 + m) * 60_000
}

/** "YYYY-MM-DDTHH:mm" plus `n` minutes. */
export function addMinutes(at: string, n: number): string {
  const t = new Date(atToUtc(at) + n * 60_000).toISOString()
  return `${t.slice(0, 10)}T${t.slice(11, 16)}`
}

/** Whole minutes from `from` to `to` (both "YYYY-MM-DDTHH:mm"). */
export function minutesBetween(from: string, to: string): number {
  return Math.round((atToUtc(to) - atToUtc(from)) / 60_000)
}

/** "12 min", "2 h 5 min", "1 day 3 h" */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, minutes)
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
  const days = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return `${plural(days, 'day')}${h ? ` ${h} h` : ''}`
}

/** Weekdays (Mon–Fri) after `from`, up to and including `to`. */
export function businessDaysBetween(from: ISODate, to: ISODate): number {
  let n = 0
  for (let t = toUtc(from) + DAY_MS; t <= toUtc(to); t += DAY_MS) {
    const dow = new Date(t).getUTCDay()
    if (dow !== 0 && dow !== 6) n += 1
  }
  return n
}

/** The date `n` weekdays (Mon–Fri) after `from`. */
export function addBusinessDays(from: ISODate, n: number): ISODate {
  let t = toUtc(from)
  for (let left = n; left > 0;) {
    t += DAY_MS
    const dow = new Date(t).getUTCDay()
    if (dow !== 0 && dow !== 6) left -= 1
  }
  return fromUtc(t)
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

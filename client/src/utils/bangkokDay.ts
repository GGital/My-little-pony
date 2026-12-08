/** Bangkok calendar days as YYYY-MM-DD (D-22, NFR-11): the day the store is open, not the day on the browser's clock. */
const DAY_MS = 24 * 3_600_000
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' })

/** The Bangkok day of an instant (an ISO string or a Date). */
export function bangkokDay(at: string | Date): string {
  const p = parts.formatToParts(typeof at === 'string' ? new Date(at) : at)
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Today's Bangkok day. Only for choosing dates (defaults, presets); an event's phase comes from the server (NFR-11). */
export const bangkokToday = (now: Date = new Date()): string => bangkokDay(now)

/** The date `days` after (or before, when negative) a YYYY-MM-DD date: calendar arithmetic, no time zone involved. */
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** True for a real calendar date written YYYY-MM-DD ("2026-02-30" is not). */
export const isRealDate = (date: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && addDays(date, 0) === date

import type { EventSummary } from '../../api/types'
import { addDays, bangkokDay, isRealDate } from '../../utils/bangkokDay'
import { GAME_VALUES } from '../../utils/games'

/**
 * The organizer Dashboard's filter rules (Sprint 3 contracts §8a, Feature-Y). Pure functions: the page asks them, so each
 * rule is unit-tested (TEST-Y-02). Only this page uses them, so they live here (AGENTS.md §4).
 */

/** E-07 `phase`, decided by the server clock (§0.1). Optional so an older response still works. */
export type Phase = 'DRAFT' | 'UPCOMING' | 'IN_PROGRESS' | 'ENDED' | 'CANCELLED'
export type OrganizerEvent = EventSummary & { phase?: Phase }

export type StatusFilter = '' | 'DRAFT' | 'PUBLISHED' | Exclude<Phase, 'DRAFT' | 'CANCELLED'> | 'CANCELLED'
export type SortKey = 'start-asc' | 'start-desc' | 'title' | 'seats'
export interface Filters {
  q: string
  status: StatusFilter
  game: string
  type: string
  from: string
  to: string
  sort: SortKey
}
export type Preset = 'week' | 'month' | 'next30' | 'past'

export const NO_FILTERS: Filters = { q: '', status: '', game: '', type: '', from: '', to: '', sort: 'start-asc' }

export const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published (all)' },
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'ENDED', label: 'Ended' },
  { value: 'CANCELLED', label: 'Cancelled' },
]
export const TYPE_OPTIONS = [
  { value: 'CASUAL', label: 'Casual' },
  { value: 'TOURNAMENT', label: 'Tournament' },
  { value: 'RELEASE', label: 'Release' },
]
export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'start-asc', label: 'Start, earliest first' },
  { value: 'start-desc', label: 'Start, latest first' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'seats', label: 'Fewest seats left' },
]
export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'next30', label: 'Next 30 days' },
  { id: 'past', label: 'Past' },
]

const SEARCH_MAX = 100
const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | '' => (allowed.includes(value as T) ? (value as T) : '')

/** The filters as the URL holds them; a value the page does not know becomes the default. */
export function readFilters(params: URLSearchParams): Filters {
  const date = (key: string) => {
    const v = params.get(key) ?? ''
    return isRealDate(v) ? v : ''
  }
  return {
    q: (params.get('q') ?? '').slice(0, SEARCH_MAX),
    status: oneOf(params.get('status'), STATUS_OPTIONS.map((o) => o.value).filter(Boolean)),
    game: oneOf(params.get('game'), GAME_VALUES),
    type: oneOf(params.get('type'), TYPE_OPTIONS.map((o) => o.value)),
    from: date('from'),
    to: date('to'),
    sort: oneOf(params.get('sort'), SORT_OPTIONS.map((o) => o.value)) || 'start-asc',
  }
}

/** The query string for the URL; a default is left out. */
export function filtersToParams(f: Filters): URLSearchParams {
  const params = new URLSearchParams()
  if (f.q) params.set('q', f.q)
  if (f.status) params.set('status', f.status)
  if (f.game) params.set('game', f.game)
  if (f.type) params.set('type', f.type)
  if (f.from) params.set('from', f.from)
  if (f.to) params.set('to', f.to)
  if (f.sort !== 'start-asc') params.set('sort', f.sort)
  return params
}

/** Where an event is: the server's `phase`, or (an older response without it) read from the status. */
export function phaseOf(e: OrganizerEvent): Phase {
  if (e.phase) return e.phase
  return e.status === 'DRAFT' ? 'DRAFT' : e.status === 'CANCELLED' ? 'CANCELLED' : 'UPCOMING'
}

/** The message for a start date after the end date, else null. */
export const rangeProblem = (f: Pick<Filters, 'from' | 'to'>): string | null =>
  f.from && f.to && f.from > f.to ? 'The end date must be on or after the start date.' : null

const matchesStatus = (phase: Phase, status: StatusFilter) =>
  !status || (status === 'PUBLISHED' ? phase === 'UPCOMING' || phase === 'IN_PROGRESS' || phase === 'ENDED' : phase === status)

/** Every filter combined with AND. A reversed range is not applied (the page shows the message instead). */
export function filterEvents<T extends OrganizerEvent>(items: T[], f: Filters): T[] {
  const q = f.q.trim().toLowerCase()
  const dates = rangeProblem(f) === null
  return items.filter((e) => {
    if (!matchesStatus(phaseOf(e), f.status)) return false
    if (f.game && e.game !== f.game) return false
    if (f.type && e.type !== f.type) return false
    if (q && ![e.title, e.venueName, e.city].some((s) => s.toLowerCase().includes(q))) return false
    if (dates && (f.from || f.to)) {
      const day = bangkokDay(e.startAt)
      if ((f.from && day < f.from) || (f.to && day > f.to)) return false
    }
    return true
  })
}

const byStart = (a: OrganizerEvent, b: OrganizerEvent) => a.startAt.localeCompare(b.startAt) || a.id - b.id

/** A sorted copy; E-07's own order (start, then id) is the default. */
export function sortEvents<T extends OrganizerEvent>(items: T[], sort: SortKey): T[] {
  const copy = [...items]
  switch (sort) {
    case 'start-desc':
      return copy.sort((a, b) => byStart(b, a))
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) || byStart(a, b))
    case 'seats':
      return copy.sort((a, b) => a.seatsRemaining - b.seatsRemaining || byStart(a, b))
    default:
      return copy.sort(byStart)
  }
}

/** The dates a preset fills in, from today's Bangkok day. Past has no start: everything before today. */
export function presetRange(preset: Preset, today: string): { from: string; to: string } {
  switch (preset) {
    case 'week': {
      const sinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
      const from = addDays(today, -sinceMonday)
      return { from, to: addDays(from, 6) }
    }
    case 'month': {
      const [y, m] = today.split('-').map(Number) as [number, number]
      return { from: `${today.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
    }
    case 'next30':
      return { from: today, to: addDays(today, 29) }
    default:
      return { from: '', to: addDays(today, -1) }
  }
}

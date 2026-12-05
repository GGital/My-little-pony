import { describe, expect, it } from 'vitest'
import { summarise, summaryQuerySchema, type SummaryFacts } from '../../../src/domain/summary.js'

// TEST-R-01 (U) and TEST-R-03 (U) · Feature-R Organizer Attendance Summary (Sprint 3 contracts §3; FR-24, BR-20, D-28,
// D-30). `summarise` turns each counted event's facts into the E-21 body, so every number is unit-tested without a
// database; the endpoint test (summary.api.test.ts) compares the same numbers with independent SQL.
const HOUR = 3_600_000
const NOW = new Date('2030-11-20T10:00:00.000Z')
const RANGE = { from: '2030-11-01', to: '2030-11-30' }

let next = 0
/** One event's facts: its status, capacity, and the latest-registration counts (active = checkedIn + registered). */
const fact = (over: Partial<SummaryFacts> & { day: number }): SummaryFacts => {
  const { day, ...rest } = over
  const startAt = new Date(Date.UTC(2030, 10, day, 12, 0))
  return {
    id: ++next,
    title: `Event ${next}`,
    startAt,
    endAt: new Date(startAt.getTime() + 3 * HOUR),
    status: 'PUBLISHED',
    capacity: 8,
    checkedIn: 0,
    registered: 0,
    ...rest,
  }
}

// AC-R-01. Three ended events (fill 75%, 50%, 100%; checked in 11 of 15 altogether), one upcoming (fill 25%), one cancelled.
// The AC's per-event attendance (8/10, 3/5, 0/0) cannot go with those fills, since an ended event's active seats are
// exactly its checked-in plus its no-shows; these counts keep the fills and the totals 11 and 15 (§3 note, S3-03).
const A = fact({ day: 3, capacity: 8, checkedIn: 5, registered: 1 }) //   active 6 → 0.75, attendance 5/6
const B = fact({ day: 5, capacity: 10, checkedIn: 3, registered: 2 }) //  active 5 → 0.5,  attendance 3/5
const C = fact({ day: 7, capacity: 4, checkedIn: 3, registered: 1 }) //   active 4 → 1,    attendance 3/4
const D = fact({ day: 25, capacity: 8, checkedIn: 0, registered: 2 }) //  upcoming, active 2 → 0.25
const F = fact({ day: 10, status: 'CANCELLED', capacity: 8, checkedIn: 0, registered: 0 })

describe('TEST-R-01 (U) summarise: the AC-R-01 month (FR-24, BR-20)', () => {
  const summary = summarise(RANGE, [F, D, C, B, A], NOW)

  it('counts 4 events and 1 cancelled event; the cancelled one is in no other number', () => {
    expect(summary.events).toBe(4)
    expect(summary.cancelledEvents).toBe(1)
    expect(summary.rows.map((r) => r.id)).not.toContain(F.id)
  })

  it('registrations are the active seats (15 + 2), check-ins the checked-in (11)', () => {
    expect(summary.registrations).toBe(17)
    expect(summary.checkIns).toBe(11)
  })

  it('averageFillRate is the mean of the events\' own fill rates: mean(0.75, 0.5, 1, 0.25) = 0.625', () => {
    expect(summary.averageFillRate).toBe(0.625)
  })

  it('attendanceRate is Σ checked in ÷ Σ (checked in + no-show) over the ended events: 11/15, not the mean of the rates', () => {
    expect(summary.attendanceRate).toBe(11 / 15)
    expect(summary.attendanceRate).not.toBe((5 / 6 + 3 / 5 + 3 / 4) / 3)
  })

  it('has one row per counted event, in startAt order, each with its phase and rates', () => {
    expect(summary.rows).toEqual([
      { id: A.id, title: A.title, startAt: A.startAt.toISOString(), phase: 'ENDED', fillRate: 0.75, attendanceRate: 5 / 6 },
      { id: B.id, title: B.title, startAt: B.startAt.toISOString(), phase: 'ENDED', fillRate: 0.5, attendanceRate: 3 / 5 },
      { id: C.id, title: C.title, startAt: C.startAt.toISOString(), phase: 'ENDED', fillRate: 1, attendanceRate: 3 / 4 },
      { id: D.id, title: D.title, startAt: D.startAt.toISOString(), phase: 'UPCOMING', fillRate: 0.25, attendanceRate: null },
    ])
  })

  it('echoes the range and returns only the contract keys', () => {
    expect(summary.from).toBe('2030-11-01')
    expect(summary.to).toBe('2030-11-30')
    expect(Object.keys(summary).sort()).toEqual(
      ['attendanceRate', 'averageFillRate', 'cancelledEvents', 'checkIns', 'events', 'from', 'registrations', 'rows', 'to'],
    )
  })

  it('does not depend on the order of the facts, and breaks a startAt tie by id', () => {
    const e1 = fact({ day: 9 })
    const e2 = fact({ day: 9 })
    expect(summarise(RANGE, [e2, e1], NOW).rows.map((r) => r.id)).toEqual([e1.id, e2.id])
    expect(summarise(RANGE, [D, A, C, B, F], NOW)).toEqual(summary)
  })
})

describe('TEST-R-01 (U) summarise: phases and edges (BR-20, D-26)', () => {
  it('an event in progress counts in events, registrations, check-ins and the average fill, but not in the attendance rate', () => {
    const live = fact({ day: 20, capacity: 10, checkedIn: 4, registered: 2 })
    const done = fact({ day: 2, capacity: 10, checkedIn: 3, registered: 1 })
    const s = summarise(RANGE, [done, live], new Date(live.startAt.getTime() + HOUR))
    expect(s.rows.find((r) => r.id === live.id)).toMatchObject({ phase: 'IN_PROGRESS', fillRate: 0.6, attendanceRate: null })
    expect(s.events).toBe(2)
    expect(s.registrations).toBe(10)
    expect(s.checkIns).toBe(7)
    expect(s.averageFillRate).toBe((0.4 + 0.6) / 2)
    expect(s.attendanceRate).toBe(3 / 4)
  })

  it('an event is ended at exactly its endAt, and in progress one millisecond before (D-26)', () => {
    const e = fact({ day: 20, checkedIn: 1, registered: 1 })
    const at = (ms: number) => new Date(e.endAt.getTime() + ms)
    expect(summarise(RANGE, [e], at(-1)).rows[0]).toMatchObject({ phase: 'IN_PROGRESS', attendanceRate: null })
    expect(summarise(RANGE, [e], at(0)).rows[0]).toMatchObject({ phase: 'ENDED', attendanceRate: 0.5 })
  })

  it('an ended event nobody came to or registered for has a fill of 0 and an attendance rate of null, and adds nothing to the divisor', () => {
    const empty = fact({ day: 2, capacity: 8 })
    const full = fact({ day: 4, capacity: 8, checkedIn: 2, registered: 2 })
    const s = summarise(RANGE, [empty, full], NOW)
    expect(s.rows[0]).toMatchObject({ id: empty.id, fillRate: 0, attendanceRate: null })
    expect(s.averageFillRate).toBe((0 + 0.5) / 2)
    expect(s.attendanceRate).toBe(0.5)
  })

  it('an upcoming event with nobody registered fills 0 of its seats: the average is 0, not null', () => {
    const s = summarise(RANGE, [fact({ day: 25 })], NOW)
    expect(s.averageFillRate).toBe(0)
    expect(s.attendanceRate).toBeNull()
  })

  it('a range with no events: zero counts, no rows, both rates null (shown "—")', () => {
    expect(summarise(RANGE, [], NOW)).toEqual({
      from: '2030-11-01',
      to: '2030-11-30',
      events: 0,
      cancelledEvents: 0,
      registrations: 0,
      checkIns: 0,
      averageFillRate: null,
      attendanceRate: null,
      rows: [],
    })
  })

  it('a range with only a cancelled event: 0 events, 1 cancelled, rates null', () => {
    const s = summarise(RANGE, [F], NOW)
    expect(s).toMatchObject({ events: 0, cancelledEvents: 1, registrations: 0, checkIns: 0, averageFillRate: null, attendanceRate: null, rows: [] })
  })

  it('a cancelled event\'s registrations are in no number', () => {
    const noisy = fact({ day: 12, status: 'CANCELLED', capacity: 8, checkedIn: 3, registered: 4 })
    expect(summarise(RANGE, [A, noisy], NOW)).toMatchObject({ events: 1, cancelledEvents: 1, registrations: 6, checkIns: 5 })
  })
})

// TEST-R-03 (U): the query schema. D-30: both ends, real dates, at most 366 days counting both ends, no other key.
const failures = (query: Record<string, unknown>) => {
  const parsed = summaryQuerySchema.safeParse(query)
  // An unknown key is reported with an empty path and the key in `keys`; every other issue names its key in the path.
  return parsed.success
    ? null
    : parsed.error.issues.map((i) => ({ key: i.code === 'unrecognized_keys' ? i.keys.join(',') : String(i.path[0]), message: i.message }))
}

describe('TEST-R-03 (U) summaryQuerySchema (AC-R-03, D-30)', () => {
  it('accepts a range and returns both dates as given', () => {
    expect(summaryQuerySchema.parse({ from: '2030-11-01', to: '2030-11-30' })).toEqual({ from: '2030-11-01', to: '2030-11-30' })
  })

  it('accepts one day, and a leap day that exists', () => {
    expect(failures({ from: '2030-11-01', to: '2030-11-01' })).toBeNull()
    expect(failures({ from: '2032-02-29', to: '2032-03-01' })).toBeNull()
  })

  it('from after to: 400 on "to" with the contract message', () => {
    expect(failures({ from: '2030-11-30', to: '2030-11-01' })).toEqual([
      { key: 'to', message: 'The end date must be on or after the start date.' },
    ])
  })

  it.each([
    ['from', { to: '2030-11-30' }],
    ['to', { from: '2030-11-01' }],
  ])('a missing %s: 400 on that key', (key, query) => {
    expect(failures(query)?.map((f) => f.key)).toEqual([key])
  })

  it.each([
    ['2026-02-30', 'not a real date'],
    ['2030-02-29', 'a leap day in a year that has none'],
    ['2030-13-01', 'month 13'],
    ['2030-1-1', 'no zero padding'],
    ['01-11-2030', 'wrong order'],
    ['2030-11-01T00:00:00Z', 'a time as well'],
    ['', 'empty'],
    [' 2030-11-01', 'a leading space'],
  ])('from=%j (%s): 400 on "from"', (value) => {
    expect(failures({ from: value, to: '2031-01-01' })?.map((f) => f.key)).toEqual(['from'])
  })

  it('both ends bad: one entry per key', () => {
    expect(failures({ from: 'x', to: 'y' })?.map((f) => f.key).sort()).toEqual(['from', 'to'])
  })

  it('366 days counted from the first day to the last is the longest range; 367 is "Choose at most one year." on "to"', () => {
    expect(failures({ from: '2030-01-01', to: '2030-12-31' })).toBeNull() //   365 days
    expect(failures({ from: '2030-01-01', to: '2031-01-01' })).toBeNull() //   366 days
    expect(failures({ from: '2032-01-01', to: '2032-12-31' })).toBeNull() //   366 days in a leap year
    expect(failures({ from: '2030-01-01', to: '2031-01-02' })).toEqual([{ key: 'to', message: 'Choose at most one year.' }]) // 367
    expect(failures({ from: '2030-01-01', to: '2040-01-01' })).toEqual([{ key: 'to', message: 'Choose at most one year.' }])
  })

  it('an unknown key is its own 400 (BR-17)', () => {
    expect(failures({ from: '2030-11-01', to: '2030-11-30', organizerId: '2' })?.map((f) => f.key)).toEqual(['organizerId'])
  })

  it('a repeated key (an array) is not a date: 400 on that key', () => {
    expect(failures({ from: ['2030-11-01', '2030-11-02'], to: '2030-11-30' })?.map((f) => f.key)).toEqual(['from'])
  })
})

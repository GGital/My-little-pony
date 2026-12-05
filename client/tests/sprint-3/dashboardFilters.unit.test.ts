import { describe, expect, it } from 'vitest'
import { addDays, bangkokDay, bangkokToday } from '../../src/utils/bangkokDay'
import {
  NO_FILTERS,
  filterEvents,
  filtersToParams,
  presetRange,
  rangeProblem,
  readFilters,
  sortEvents,
  type Filters,
  type OrganizerEvent,
} from '../../src/pages/organizer/dashboardFilters'

// TEST-Y-02 (U) · Feature-Y organizer Dashboard filter rules (Sprint 3 contracts §8a; AC-Y-02, FR-07, D-22, NFR-11).
// Pure functions: the page only asks them. Every Bangkok day below is UTC+7, so 16:30Z is 23:30 and 17:30Z is 00:30 next day.
let n = 0
function ev(title: string, startAt: string, over: Partial<OrganizerEvent> = {}): OrganizerEvent {
  n += 1
  return {
    id: n,
    title,
    type: 'CASUAL',
    format: 'CONSTRUCTED',
    venueName: 'Quantum Cards',
    city: 'Bangkok',
    startAt,
    endAt: startAt,
    feeLabel: 'THB 250',
    capacity: 10,
    registeredCount: 4,
    seatsRemaining: 6,
    status: 'PUBLISHED',
    phase: 'UPCOMING',
    game: 'MAGIC',
    ...over,
  } as OrganizerEvent
}

const draft = ev('Prerelease Planning', '2026-12-20T10:00:00.000Z', { status: 'DRAFT', phase: 'DRAFT', game: 'POKEMON', type: 'RELEASE', seatsRemaining: 10, registeredCount: 0 })
const upcoming = ev('Friday Night Constructed', '2026-12-11T12:00:00.000Z', { seatsRemaining: 2, registeredCount: 8 })
const live = ev('Swiss Demo Cup', '2026-12-05T09:00:00.000Z', { phase: 'IN_PROGRESS', type: 'TOURNAMENT', game: 'YUGIOH', venueName: "Dragon's Den", seatsRemaining: 0, registeredCount: 10 })
const ended = ev("Last Week's League Night", '2026-11-28T12:00:00.000Z', { phase: 'ENDED', seatsRemaining: 5, registeredCount: 5 })
const cancelled = ev('Cancelled Sealed', '2026-12-12T12:00:00.000Z', { status: 'CANCELLED', phase: 'CANCELLED', type: 'RELEASE', game: 'ONE_PIECE', city: 'Chiang Mai' })
const lateNight = ev('Late Night Draft', '2026-12-08T16:30:00.000Z') // 23:30 on 8 Dec in Bangkok
const afterMidnight = ev('After Midnight Draft', '2026-12-08T17:30:00.000Z') // 00:30 on 9 Dec in Bangkok
const ALL = [ended, live, lateNight, afterMidnight, upcoming, cancelled, draft]
const titles = (items: OrganizerEvent[]) => items.map((i) => i.title)
const f = (over: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...over })

describe('TEST-Y-02 (U) Bangkok days', () => {
  it('bangkokDay is the Bangkok calendar day of an instant: 23:30 stays, 00:30 is the next day', () => {
    expect(bangkokDay('2026-12-08T16:30:00.000Z')).toBe('2026-12-08')
    expect(bangkokDay('2026-12-08T17:00:00.000Z')).toBe('2026-12-09')
    expect(bangkokDay('2026-12-08T17:30:00.000Z')).toBe('2026-12-09')
  })
  it('bangkokToday takes the Bangkok date from a given moment, and addDays moves a YYYY-MM-DD date', () => {
    expect(bangkokToday(new Date('2026-12-05T16:59:59.000Z'))).toBe('2026-12-05')
    expect(bangkokToday(new Date('2026-12-05T17:00:00.000Z'))).toBe('2026-12-06')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('TEST-Y-02 (U) filterEvents (AC-Y-02)', () => {
  it('no filters keep every event in the order given', () => {
    expect(filterEvents(ALL, NO_FILTERS)).toEqual(ALL)
  })

  it('status: each phase on its own, and "Published (all)" is the three live phases without drafts or cancelled', () => {
    expect(titles(filterEvents(ALL, f({ status: 'DRAFT' })))).toEqual(['Prerelease Planning'])
    expect(titles(filterEvents(ALL, f({ status: 'UPCOMING' })))).toEqual(['Late Night Draft', 'After Midnight Draft', 'Friday Night Constructed'])
    expect(titles(filterEvents(ALL, f({ status: 'IN_PROGRESS' })))).toEqual(['Swiss Demo Cup'])
    expect(titles(filterEvents(ALL, f({ status: 'ENDED' })))).toEqual(["Last Week's League Night"])
    expect(titles(filterEvents(ALL, f({ status: 'CANCELLED' })))).toEqual(['Cancelled Sealed'])
    expect(titles(filterEvents(ALL, f({ status: 'PUBLISHED' })))).toEqual([
      "Last Week's League Night",
      'Swiss Demo Cup',
      'Late Night Draft',
      'After Midnight Draft',
      'Friday Night Constructed',
    ])
  })

  it('an event that came without a phase (an older response) is read from its status: PUBLISHED counts as upcoming', () => {
    const old = { ...upcoming, phase: undefined } as OrganizerEvent
    expect(filterEvents([old], f({ status: 'UPCOMING' }))).toHaveLength(1)
    expect(filterEvents([{ ...draft, phase: undefined } as OrganizerEvent], f({ status: 'DRAFT' }))).toHaveLength(1)
    expect(filterEvents([{ ...cancelled, phase: undefined } as OrganizerEvent], f({ status: 'CANCELLED' }))).toHaveLength(1)
  })

  it('game and event type', () => {
    expect(titles(filterEvents(ALL, f({ game: 'YUGIOH' })))).toEqual(['Swiss Demo Cup'])
    expect(titles(filterEvents(ALL, f({ type: 'RELEASE' })))).toEqual(['Cancelled Sealed', 'Prerelease Planning'])
    expect(titles(filterEvents(ALL, f({ game: 'MAGIC', type: 'CASUAL' })))).toHaveLength(4)
  })

  it('search matches title, venue and city, ignoring case and spaces at the ends', () => {
    expect(titles(filterEvents(ALL, f({ q: '  swiss ' })))).toEqual(['Swiss Demo Cup'])
    expect(titles(filterEvents(ALL, f({ q: "DRAGON'S" })))).toEqual(['Swiss Demo Cup'])
    expect(titles(filterEvents(ALL, f({ q: 'chiang' })))).toEqual(['Cancelled Sealed'])
    expect(filterEvents(ALL, f({ q: 'no such event' }))).toEqual([])
  })

  it('the date range uses the Bangkok day of the start, both ends included: 23:30 on the 8th is in, 00:30 on the 9th is out of "to 8th"', () => {
    expect(titles(filterEvents(ALL, f({ from: '2026-12-08', to: '2026-12-08' })))).toEqual(['Late Night Draft'])
    expect(titles(filterEvents(ALL, f({ from: '2026-12-09', to: '2026-12-09' })))).toEqual(['After Midnight Draft'])
    expect(titles(filterEvents(ALL, f({ from: '2026-12-08', to: '2026-12-09' })))).toEqual(['Late Night Draft', 'After Midnight Draft'])
  })

  it('from alone and to alone are open ranges', () => {
    expect(titles(filterEvents(ALL, f({ from: '2026-12-12' })))).toEqual(['Cancelled Sealed', 'Prerelease Planning'])
    expect(titles(filterEvents(ALL, f({ to: '2026-11-30' })))).toEqual(["Last Week's League Night"])
  })

  it('filters combine with AND; a start after the end is not applied (the page shows the message instead)', () => {
    expect(titles(filterEvents(ALL, f({ status: 'UPCOMING', from: '2026-12-09' })))).toEqual(['After Midnight Draft', 'Friday Night Constructed'])
    expect(rangeProblem(f({ from: '2026-12-10', to: '2026-12-01' }))).toBe('The end date must be on or after the start date.')
    expect(rangeProblem(f({ from: '2026-12-01', to: '2026-12-01' }))).toBeNull()
    expect(rangeProblem(f({ from: '2026-12-01' }))).toBeNull()
    expect(filterEvents(ALL, f({ from: '2026-12-10', to: '2026-12-01' }))).toEqual(ALL)
  })
})

describe('TEST-Y-02 (U) sortEvents (AC-Y-02)', () => {
  it('start earliest first is the order given; latest first reverses it; the input is not changed', () => {
    const before = [...ALL]
    expect(titles(sortEvents(ALL, 'start-asc'))).toEqual(titles(ALL))
    expect(titles(sortEvents(ALL, 'start-desc'))).toEqual(titles([...ALL].reverse()))
    expect(ALL).toEqual(before)
  })
  it('title A–Z ignores case', () => {
    const sorted = sortEvents([...ALL, ev('apple cup', '2026-12-30T10:00:00.000Z')], 'title')
    expect(titles(sorted)[0]).toBe('After Midnight Draft')
    expect(titles(sorted)[1]).toBe('apple cup')
  })
  it('fewest seats left first, then the earliest start', () => {
    expect(titles(sortEvents(ALL, 'seats'))).toEqual([
      'Swiss Demo Cup',
      'Friday Night Constructed',
      "Last Week's League Night",
      'Late Night Draft',
      'After Midnight Draft',
      'Cancelled Sealed',
      'Prerelease Planning',
    ])
  })
})

describe('TEST-Y-02 (U) presets (AC-Y-02)', () => {
  it('this week is Monday to Sunday of the Bangkok day (Sat 5 Dec 2026: 30 Nov to 6 Dec; on a Monday it starts that day; on a Sunday it ends that day)', () => {
    expect(presetRange('week', '2026-12-05')).toEqual({ from: '2026-11-30', to: '2026-12-06' })
    expect(presetRange('week', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-06' })
    expect(presetRange('week', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' })
  })
  it('this month is the first to the last day (28 days in Feb 2027, 31 in Dec 2026)', () => {
    expect(presetRange('month', '2026-12-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(presetRange('month', '2027-02-15')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })
  it('next 30 days is today to today + 29; past is everything before today', () => {
    expect(presetRange('next30', '2026-12-05')).toEqual({ from: '2026-12-05', to: '2027-01-03' })
    expect(presetRange('past', '2026-12-05')).toEqual({ from: '', to: '2026-12-04' })
  })
})

describe('TEST-Y-02 (U) the URL (AC-Y-03)', () => {
  it('reads every filter and leaves defaults out when writing', () => {
    const params = new URLSearchParams('q=swiss&status=IN_PROGRESS&game=YUGIOH&type=TOURNAMENT&from=2026-12-01&to=2026-12-31&sort=title')
    const read = readFilters(params)
    expect(read).toEqual({ q: 'swiss', status: 'IN_PROGRESS', game: 'YUGIOH', type: 'TOURNAMENT', from: '2026-12-01', to: '2026-12-31', sort: 'title' })
    expect(filtersToParams(read).toString()).toBe(params.toString())
    expect(filtersToParams(NO_FILTERS).toString()).toBe('')
  })
  it('values the page does not know are ignored', () => {
    expect(readFilters(new URLSearchParams('status=BOGUS&game=NOPE&type=X&sort=random&from=yesterday&to=2026-13-40'))).toEqual(NO_FILTERS)
  })
  it('a type or game from the URL is kept only when it is one the page offers', () => {
    expect(readFilters(new URLSearchParams('type=CASUAL&game=MAGIC'))).toMatchObject({ type: 'CASUAL', game: 'MAGIC' })
  })
})

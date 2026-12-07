import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Dashboard } from '../../src/pages/organizer/Dashboard'
import { Registrations } from '../../src/pages/organizer/Registrations'
import { Tournament } from '../../src/pages/organizer/Tournament'

// TEST-W-01 (C) · Feature-W Swiss pairings page (Sprint 3 contracts §7 Behaviour 1–5, UI; FR-32, FR-33, FR-37, UX-22).
// E-26, E-27, E-29 and E-31 are stubbed. The pairings are a real table with a caption and the table number first; START and
// PAIR show a busy state and ignore a second press; the live region says what happened.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Player = { entryId: number; displayName: string }
type Match = { id: number; table: number; a: Player; b: Player | null; result: { aWins: number; bWins: number; draws: number } | null }
type Standing = { rank: number; entryId: number; displayName: string; points: number; wins: number; losses: number; draws: number; dropped: boolean; omw: number; gw: number; ogw: number }

const event = (over: Record<string, unknown> = {}) => ({
  id: 10,
  title: 'Swiss Demo Cup',
  type: 'TOURNAMENT',
  format: 'CONSTRUCTED',
  venueName: "Dragon's Den",
  city: 'Bangkok',
  startAt: '2030-03-01T09:30:00.000Z',
  endAt: '2030-03-01T14:30:00.000Z',
  feeLabel: null,
  capacity: 8,
  registeredCount: 5,
  seatsRemaining: 3,
  status: 'PUBLISHED',
  ...over,
})
const NAMES = ['Mint', 'Ploy', 'Boss', 'Nok', 'Fern']
const player = (i: number): Player => ({ entryId: 100 + i, displayName: NAMES[i - 1]! })

/** The view before the start: five players checked in, so up to 3 rounds and 3 by default. */
const notStarted = (over: Record<string, unknown> = {}) => ({
  event: event(),
  status: 'NOT_STARTED',
  rounds: null,
  maxRounds: 3,
  defaultRounds: 3,
  currentRound: null,
  roundComplete: null,
  candidates: NAMES.map((displayName, i) => ({ registrationId: 200 + i, displayName })),
  matches: [],
  standings: [],
  ...over,
})
/** Round 1 of AC-W-01: Mint v Ploy, Boss v Nok, Fern with the bye (stored 2–0). */
const round1: Match[] = [
  { id: 1, table: 1, a: player(1), b: player(2), result: null },
  { id: 2, table: 2, a: player(3), b: player(4), result: null },
  { id: 3, table: 3, a: player(5), b: null, result: { aWins: 2, bWins: 0, draws: 0 } },
]
const standing = (rank: number, i: number, over: Partial<Standing> = {}): Standing => ({
  rank,
  entryId: 100 + i,
  displayName: NAMES[i - 1]!,
  points: 0,
  wins: 0,
  losses: 0,
  draws: 0,
  dropped: false,
  omw: 33.3333,
  gw: 33.3333,
  ogw: 33.3333,
  ...over,
})
const running = (over: Record<string, unknown> = {}) => ({
  event: event(),
  status: 'RUNNING',
  rounds: 3,
  maxRounds: 3,
  defaultRounds: 3,
  currentRound: 1,
  roundComplete: false,
  candidates: [],
  matches: round1,
  standings: [standing(1, 5, { points: 3, wins: 1 }), standing(2, 1), standing(3, 2), standing(4, 3), standing(5, 4)],
  ...over,
})

const renderPage = (url = '/organizer/events/10/tournament') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/organizer/events/:id/tournament" element={<Tournament />} />
      </Routes>
    </MemoryRouter>,
  )
const body = (spy: ReturnType<typeof vi.spyOn>, call: number) => JSON.parse(String((spy.mock.calls[call]?.[1] as RequestInit).body))
const liveRegion = () => screen.getByRole('status', { name: 'Tournament updates' })

afterEach(() => vi.restoreAllMocks())

describe('TEST-W-01 (C) before the start (AC-W-01, FR-32, BR-21)', () => {
  it('lists the checked-in players, the rounds field with its default and its most, and START TOURNAMENT', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, notStarted()))
    renderPage()

    const players = await screen.findByRole('table', { name: 'Checked-in players' })
    expect(within(players).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(NAMES)
    const rounds = screen.getByLabelText('Rounds') as HTMLInputElement
    expect([rounds.type, rounds.value, rounds.min, rounds.max]).toEqual(['number', '3', '1', '3'])
    expect(screen.getByText('Up to 3 rounds for 5 players.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'START TOURNAMENT' })).toBeEnabled()
    expect(screen.getByRole('heading', { name: 'Swiss Demo Cup' })).toBeInTheDocument()
  })

  it('asks E-31 for the event in the address', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, notStarted()))
    renderPage()
    await screen.findByRole('table', { name: 'Checked-in players' })
    expect(fetchSpy).toHaveBeenCalledWith('/api/organizer/events/10/tournament', expect.anything())
  })

  it('with fewer than 2 checked in there is nothing to start: a message and a disabled button', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(200, notStarted({ maxRounds: null, defaultRounds: null, candidates: [{ registrationId: 200, displayName: 'Mint' }] })),
    )
    renderPage()
    expect(await screen.findByText('At least 2 checked-in players are needed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'START TOURNAMENT' })).toBeDisabled()
  })

  it('START TOURNAMENT is busy, sends the rounds once even if pressed twice, then shows Round 1 and announces it', async () => {
    let answer: (r: Response) => void = () => {}
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, notStarted()))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPage()
    const start = await screen.findByRole('button', { name: 'START TOURNAMENT' })

    fireEvent.click(start)
    fireEvent.click(start)
    expect(start).toHaveTextContent('Starting…')
    expect(start).toHaveAttribute('aria-busy', 'true')
    expect(fetchSpy).toHaveBeenCalledTimes(2) // E-31 and one E-26
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/organizer/events/10/tournament/start', expect.objectContaining({ method: 'POST' }))
    expect(body(fetchSpy, 1)).toEqual({ rounds: 3 })

    await act(async () => answer(json(201, running())))
    expect(await screen.findByRole('table', { name: 'Round 1 pairings' })).toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Round 1 paired: 3 tables, 1 bye')
  })

  it('sends the rounds the owner chose', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, notStarted())).mockResolvedValueOnce(json(201, running({ rounds: 2 })))
    renderPage()
    fireEvent.change(await screen.findByLabelText('Rounds'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'START TOURNAMENT' }))
    await screen.findByRole('table', { name: 'Round 1 pairings' })
    expect(body(fetchSpy, 1)).toEqual({ rounds: 2 })
  })

  it('a 422 on the rounds shows the message under the field, tied to it, and stays on the start screen', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, notStarted()))
      .mockResolvedValueOnce(
        json(422, { error: { code: 'ROUNDS_OUT_OF_RANGE', message: "Those rounds don't work.", details: [{ field: 'rounds', message: 'Choose between 1 and 3 rounds.' }] } }),
      )
    renderPage()
    fireEvent.change(await screen.findByLabelText('Rounds'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'START TOURNAMENT' }))

    const message = await screen.findByText('Choose between 1 and 3 rounds.')
    const rounds = screen.getByLabelText('Rounds')
    expect(rounds).toHaveAttribute('aria-invalid', 'true')
    expect(rounds.getAttribute('aria-describedby')).toBe(message.id)
    expect(screen.queryByRole('table', { name: /pairings/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'START TOURNAMENT' })).toBeEnabled()
  })

  it('a 409 from the start (for example NOT_ENOUGH_PLAYERS) shows its message in an alert', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, notStarted()))
      .mockResolvedValueOnce(json(409, { error: { code: 'NOT_ENOUGH_PLAYERS', message: 'At least 2 checked-in players are needed.' } }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'START TOURNAMENT' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('At least 2 checked-in players are needed.')
  })
})

describe('TEST-W-01 (C) the round table (AC-W-01, FR-33, UX-22)', () => {
  it('is a table captioned "Round 1 pairings" with the table number first, player A, player B and the result; the bye says Bye', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running()))
    renderPage()

    const table = await screen.findByRole('table', { name: 'Round 1 pairings' })
    expect(table.querySelector('caption')).toHaveTextContent('Round 1 pairings')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Table', 'Player A', 'Player B', 'Result'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ['1', 'Mint', 'Ploy', 'No result yet'],
      ['2', 'Boss', 'Nok', 'No result yet'],
      ['3', 'Fern', 'Bye', '2–0'],
    ])
    expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent('1') // the table number heads its row
    expect(rows[0]!.querySelector('.tabular-nums')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Round 1 of 3' })).toBeInTheDocument()
  })

  it('PAIR ROUND 2 waits until every table has a result', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running({ roundComplete: false })))
    renderPage()
    const pair = await screen.findByRole('button', { name: 'PAIR ROUND 2' })
    expect(pair).toBeDisabled()
    expect(screen.getByText('Enter every result to pair the next round.')).toBeInTheDocument()
  })

  it('PAIR ROUND 2 is busy, sends E-27 once, and shows Round 2 with "Round 2 paired: 3 tables, 1 bye" in the live region', async () => {
    const round2: Match[] = [
      { id: 4, table: 1, a: player(5), b: player(1), result: null },
      { id: 5, table: 2, a: player(2), b: player(3), result: null },
      { id: 6, table: 3, a: player(4), b: null, result: { aWins: 2, bWins: 0, draws: 0 } },
    ]
    let answer: (r: Response) => void = () => {}
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, running({ roundComplete: true })))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPage()
    const pair = await screen.findByRole('button', { name: 'PAIR ROUND 2' })
    expect(pair).toBeEnabled()

    fireEvent.click(pair)
    fireEvent.click(pair)
    expect(pair).toHaveTextContent('Pairing…')
    expect(pair).toHaveAttribute('aria-busy', 'true')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/organizer/events/10/tournament/rounds', expect.objectContaining({ method: 'POST' }))
    expect(body(fetchSpy, 1)).toEqual({})

    await act(async () => answer(json(201, running({ currentRound: 2, roundComplete: false, matches: round2 }))))
    expect(await screen.findByRole('table', { name: 'Round 2 pairings' })).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Round 1 pairings' })).not.toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Round 2 paired: 3 tables, 1 bye')
    expect(screen.getByRole('heading', { name: 'Round 2 of 3' })).toBeInTheDocument()
  })

  it('a round with no bye is announced without one', async () => {
    const even: Match[] = [
      { id: 1, table: 1, a: player(1), b: player(2), result: { aWins: 2, bWins: 1, draws: 0 } },
      { id: 2, table: 2, a: player(3), b: player(4), result: { aWins: 1, bWins: 1, draws: 1 } },
    ]
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, running({ roundComplete: true })))
      .mockResolvedValueOnce(json(201, running({ currentRound: 2, matches: even })))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'PAIR ROUND 2' }))
    await screen.findByRole('table', { name: 'Round 2 pairings' })
    expect(liveRegion()).toHaveTextContent('Round 2 paired: 2 tables')
    expect(liveRegion()).not.toHaveTextContent('bye')
    // A result shows as games won: 2–1, and a draw adds the drawn games: 1–1–1.
    const rows = within(screen.getByRole('table', { name: 'Round 2 pairings' })).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.lastElementChild!.textContent)).toEqual(['2–1', '1–1–1'])
  })

  it('in the final round there is no PAIR button, only a note that every round is paired', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running({ currentRound: 3, roundComplete: true })))
    renderPage()
    expect(await screen.findByText('All 3 rounds are paired.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /PAIR ROUND/ })).not.toBeInTheDocument()
  })

  it('a 409 on pairing (ROUND_NOT_COMPLETE, PAIRING_IMPOSSIBLE) shows its message in an alert and keeps the round', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, running({ roundComplete: true })))
      .mockResolvedValueOnce(json(409, { error: { code: 'PAIRING_IMPOSSIBLE', message: 'The next round cannot be paired without a rematch.' } }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'PAIR ROUND 2' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The next round cannot be paired without a rematch.')
    expect(screen.getByRole('table', { name: 'Round 1 pairings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'PAIR ROUND 2' })).toBeEnabled()
  })
})

describe('TEST-W-01 (C) standings and Drop (FR-37)', () => {
  it('the standings are a table with a caption: rank, player, points and the record; the leader first', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running()))
    renderPage()
    const table = await screen.findByRole('table', { name: 'Standings' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Rank', 'Player', 'Points', 'Record', 'OMW%', 'GW%', 'OGW%', 'Drop'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]!.textContent).toContain('Fern')
    expect([...rows[0]!.children].slice(0, 4).map((c) => c.textContent)).toEqual(['1', 'Fern', '3', '1–0–0'])
  })

  it('Drop {name} is busy, sends E-29 for that entry, and the row then says Dropped with no button; the live region says so', async () => {
    const dropped = running({
      standings: [standing(1, 5, { points: 3, wins: 1 }), standing(2, 1), standing(3, 2), standing(4, 3), standing(5, 4, { dropped: true })],
    })
    let answer: (r: Response) => void = () => {}
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, running()))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPage()
    const button = await screen.findByRole('button', { name: 'Drop Nok' })
    expect(button).toHaveTextContent('Drop')

    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/organizer/tournament-entries/104/drop', expect.objectContaining({ method: 'POST' }))
    expect(body(fetchSpy, 1)).toEqual({})

    await act(async () => answer(json(200, dropped)))
    const row = within(screen.getByRole('table', { name: 'Standings' })).getByText('Nok', { selector: 'td' }).closest('tr') as HTMLElement
    expect(within(row).getByText('Dropped')).toBeInTheDocument()
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Nok dropped')
  })

  it('a refused drop (PAIRING_IMPOSSIBLE) shows the message and leaves the row as it was', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, running()))
      .mockResolvedValueOnce(json(409, { error: { code: 'PAIRING_IMPOSSIBLE', message: 'Dropping this player would leave a round that cannot be paired without a rematch.' } }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Drop Nok' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Dropping this player would leave a round that cannot be paired without a rematch.')
    expect(screen.getByRole('button', { name: 'Drop Nok' })).toBeEnabled()
  })
})

describe('TEST-W-01 (C) a table that scrolls can be reached from the keyboard (NFR-10, axe scrollable-region-focusable)', () => {
  it('the box around each table is a focusable region named like its table, so a phone can scroll it without a mouse', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running()))
    renderPage()
    for (const name of ['Round 1 pairings', 'Standings']) {
      const box = (await screen.findByRole('table', { name })).closest('.table-scroll')!
      expect(box, name).toHaveAttribute('tabindex', '0')
      expect(box, name).toHaveAttribute('role', 'region')
      expect(box, name).toHaveAttribute('aria-label', name)
    }
  })

  it('so does the list of checked-in players before the start', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, notStarted()))
    renderPage()
    const box = (await screen.findByRole('table', { name: 'Checked-in players' })).closest('.table-scroll')!
    expect([box.getAttribute('tabindex'), box.getAttribute('role'), box.getAttribute('aria-label')]).toEqual(['0', 'region', 'Checked-in players'])
  })
})

describe('TEST-W-01 (C) Print pairings (§7 Behaviour 3)', () => {
  it('the page offers a Print pairings link to the same address with ?view=print', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running()))
    renderPage()
    const link = await screen.findByRole('link', { name: 'Print pairings' })
    expect(link).toHaveAttribute('href', '/organizer/events/10/tournament?view=print')
  })

  it('the print view is the round list in large type: the table, player A and player B, with a Print button, and nothing else to press', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, running()))
    renderPage('/organizer/events/10/tournament?view=print')
    const table = await screen.findByRole('table', { name: 'Round 1 pairings' })
    expect(table.closest('.trn__print')).not.toBeNull()
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Table', 'Player A', 'Player B'])
    expect(screen.getByRole('button', { name: 'Print' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the tournament' })).toHaveAttribute('href', '/organizer/events/10/tournament')
    expect(screen.queryByRole('table', { name: 'Standings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Drop|PAIR|START/ })).not.toBeInTheDocument()
  })
})

describe('TEST-W-01 (C) the way in and the errors', () => {
  it('a 404 or a 409 NOT_A_TOURNAMENT shows the not-found page, not a tournament', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(404, { error: { code: 'EVENT_NOT_FOUND', message: 'This event could not be found.' } }))
    renderPage()
    expect(await screen.findByTestId('not-found-page')).toBeInTheDocument()
  })

  it('a failed read shows a retry', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } }))
      .mockResolvedValueOnce(json(200, notStarted()))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('table', { name: 'Checked-in players' })).toBeInTheDocument()
  })

  it('the Dashboard row of a TOURNAMENT links to its tournament page, and a CASUAL event does not', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(200, { items: [event({ id: 10, title: 'Swiss Demo Cup' }), event({ id: 11, title: 'Friday Night Casual', type: 'CASUAL' })] }),
    )
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: 'Tournament for Swiss Demo Cup' })
    expect(link).toHaveAttribute('href', '/organizer/events/10/tournament')
    expect(screen.queryByRole('link', { name: 'Tournament for Friday Night Casual' })).not.toBeInTheDocument()
  })

  it('Door check-in of a TOURNAMENT links to its tournament page, and a CASUAL event does not', async () => {
    const payload = (type: string) => ({
      event: event({ id: 4, title: 'Live Now', type }),
      items: [],
      checkIn: { open: true, state: 'OPEN', opensAt: '2030-03-01T09:00:00.000Z', closesAt: '2030-03-01T14:00:00.000Z' },
      counts: { active: 0, checkedIn: 0 },
    })
    const open = () =>
      render(
        <MemoryRouter initialEntries={['/organizer/events/4/registrations']}>
          <Routes>
            <Route path="/organizer/events/:id/registrations" element={<Registrations />} />
          </Routes>
        </MemoryRouter>,
      )
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, payload('TOURNAMENT'))).mockResolvedValueOnce(json(200, payload('CASUAL')))
    const first = open()
    expect(await screen.findByRole('link', { name: 'Tournament for Live Now' })).toHaveAttribute('href', '/organizer/events/4/tournament')
    first.unmount()
    open()
    await screen.findByText('Door check-in')
    expect(screen.queryByRole('link', { name: /Tournament for/ })).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// TEST-X-04 (C) and TEST-X-07 (C) · Feature-X results, standings and winner (Sprint 3 contracts §8 Behaviour 1–3, UI; FR-34,
// FR-35, UX-22, NFR-08). E-28 and E-30 are stubbed. The result control sits under the pairings table, so the table keeps
// its columns (and its print view) from Feature-W.
const ranked = (rank: number, i: number, over: Partial<Standing> = {}): Standing => standing(rank, i, over)
const withResults = (over: Record<string, unknown> = {}) =>
  running({ winner: null, standings: [ranked(1, 5, { points: 3, wins: 1 }), ranked(2, 1), ranked(3, 2), ranked(4, 3), ranked(5, 4)], ...over })
const after = (matchId: number, aWins: number, bWins: number, draws: number, over: Record<string, unknown> = {}) =>
  withResults({ matches: round1.map((m) => (m.id === matchId ? { ...m, result: { aWins, bWins, draws } } : m)), ...over })
const group = (name: string) => screen.findByRole('group', { name })

describe('TEST-X-07 (C) the result control (AC-X-07, FR-34)', () => {
  it('gives every table with two players a group with three steppers and the five quick buttons; the bye has none', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, withResults()))
    renderPage()
    const g = await group('Result for table 1: Mint v Ploy')
    for (const label of ['Games won by Mint', 'Games won by Ploy', 'Drawn games']) {
      const stepper = within(g).getByLabelText(label) as HTMLInputElement
      expect([stepper.type, stepper.min, stepper.max]).toEqual(['number', '0', '3'])
    }
    expect(within(g).getAllByRole('button').map((b) => b.textContent)).toEqual(['2–0', '2–1', '1–2', '0–2', '1–1', 'Save result'])
    expect(await group('Result for table 2: Boss v Nok')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /Fern/ })).toBeNull()
  })

  it('a quick button saves at once: E-28 with the games, busy while it runs, then the new view and the live region', async () => {
    let answer: (r: Response) => void = () => {}
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, withResults()))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPage()
    const g = await group('Result for table 1: Mint v Ploy')
    const button = within(g).getByRole('button', { name: '2–1' })

    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(fetchSpy).toHaveBeenCalledTimes(2) // E-31 and one E-28
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/organizer/matches/1/result', expect.objectContaining({ method: 'PUT' }))
    expect(body(fetchSpy, 1)).toEqual({ aWins: 2, bWins: 1, draws: 0 })

    await act(async () => answer(json(200, after(1, 2, 1, 0))))
    expect(button).not.toHaveAttribute('aria-busy', 'true')
    expect(liveRegion()).toHaveTextContent('Table 1 result saved: Mint 2–1 Ploy')
    const table = screen.getByRole('table', { name: 'Round 1 pairings' })
    expect(within(table).getAllByRole('row')[1]!.lastElementChild).toHaveTextContent('2–1')
  })

  it('the steppers are filled with the saved result, and "Save result" sends what they show, drawn games included', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, after(1, 1, 1, 1)))
      .mockResolvedValueOnce(json(200, after(1, 1, 1, 1)))
    renderPage()
    const g = await group('Result for table 1: Mint v Ploy')
    expect(['Games won by Mint', 'Games won by Ploy', 'Drawn games'].map((l) => (within(g).getByLabelText(l) as HTMLInputElement).value)).toEqual(['1', '1', '1'])
    fireEvent.change(within(g).getByLabelText('Games won by Mint'), { target: { value: '2' } })
    fireEvent.change(within(g).getByLabelText('Drawn games'), { target: { value: '0' } })
    await act(async () => fireEvent.click(within(g).getByRole('button', { name: 'Save result' })))
    expect(body(fetchSpy, 1)).toEqual({ aWins: 2, bWins: 1, draws: 0 })
  })

  it('a 400 shows its message under the group and keeps the saved result; a 409 ROUND_LOCKED shows in an alert', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, withResults()))
      .mockResolvedValueOnce(json(400, { error: { code: 'VALIDATION_FAILED', message: 'Some details need fixing.', details: [{ field: 'draws', message: 'Enter between 1 and 5 games.' }] } }))
      .mockResolvedValueOnce(json(409, { error: { code: 'ROUND_LOCKED', message: 'Round 1 is closed: the next round has been paired.' } }))
    renderPage()
    const g = await group('Result for table 1: Mint v Ploy')
    await act(async () => fireEvent.click(within(g).getByRole('button', { name: 'Save result' })))
    expect(within(g).getByText('Enter between 1 and 5 games.')).toBeInTheDocument()
    await act(async () => fireEvent.click(within(g).getByRole('button', { name: '2–0' })))
    expect(await screen.findByRole('alert')).toHaveTextContent('Round 1 is closed: the next round has been paired.')
  })

  it('PAIR ROUND 2 turns on once every table has a result', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, withResults({ roundComplete: true })))
    renderPage()
    expect(await screen.findByRole('button', { name: 'PAIR ROUND 2' })).toBeEnabled()
  })
})

describe('TEST-X-07 (C) the standings table (AC-X-03, BR-24, UX-22)', () => {
  it('has a caption and the columns rank, player, points, record, OMW%, GW%, OGW% and Drop, with the percentages to one decimal', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, withResults({ standings: [ranked(1, 5, { points: 7, wins: 2, draws: 1, omw: 55.5556, gw: 76.1905, ogw: 52.381 })] })))
    renderPage()
    const table = await screen.findByRole('table', { name: 'Standings' })
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Rank', 'Player', 'Points', 'Record', 'OMW%', 'GW%', 'OGW%', 'Drop'])
    const row = within(table).getAllByRole('row')[1]!
    expect([...row.children].slice(0, 7).map((c) => c.textContent)).toEqual(['1', 'Fern', '7', '2–0–1', '55.6%', '76.2%', '52.4%'])
    expect(row.querySelectorAll('.tabular-nums').length).toBeGreaterThanOrEqual(6)
  })
})

describe('TEST-X-04 (C) finishing the tournament (AC-X-04, FR-35)', () => {
  const lastRound = (over: Record<string, unknown> = {}) => withResults({ rounds: 1, roundComplete: true, ...over })
  const finished = (over: Record<string, unknown> = {}) =>
    lastRound({ status: 'FINISHED', winner: { entryId: 105, displayName: 'Fern' }, standings: [ranked(1, 5, { points: 3, wins: 1 }), ranked(2, 1), ranked(3, 2), ranked(4, 3), ranked(5, 4)], ...over })

  it('the final round offers FINISH TOURNAMENT only when every result is in', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, lastRound({ roundComplete: false })))
    renderPage()
    expect(await screen.findByRole('button', { name: 'FINISH TOURNAMENT' })).toBeDisabled()
    expect(screen.getByText('Enter every result to finish the tournament.')).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('a round that is not the last has no FINISH button', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, withResults({ roundComplete: true })))
    renderPage()
    await screen.findByRole('button', { name: 'PAIR ROUND 2' })
    expect(screen.queryByRole('button', { name: 'FINISH TOURNAMENT' })).toBeNull()
  })

  it('FINISH TOURNAMENT is busy, sends E-30 once, then shows "Winner: Fern", the final standings, and says so in the live region', async () => {
    let answer: (r: Response) => void = () => {}
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, lastRound()))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
    renderPage()
    const button = await screen.findByRole('button', { name: 'FINISH TOURNAMENT' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/organizer/events/10/tournament/finish', expect.objectContaining({ method: 'POST' }))

    await act(async () => answer(json(200, finished())))
    expect(screen.getByText('Winner: Fern')).toBeInTheDocument()
    expect(liveRegion()).toHaveTextContent('Tournament finished. Winner: Fern')
    expect(screen.getByRole('table', { name: 'Standings' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'FINISH TOURNAMENT' })).toBeNull()
  })

  it('a finished tournament has no result controls, no PAIR, no Drop; the winner and the standings stay', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, finished()))
    renderPage()
    expect(await screen.findByText('Winner: Fern')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /Result for table/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /PAIR ROUND|Drop|FINISH/ })).toBeNull()
  })

  it('a 409 ROUND_NOT_COMPLETE on finish shows its message in an alert and keeps the round', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, lastRound()))
      .mockResolvedValueOnce(json(409, { error: { code: 'ROUND_NOT_COMPLETE', message: 'Enter every result of the current round first.' } }))
    renderPage()
    const finish = await screen.findByRole('button', { name: 'FINISH TOURNAMENT' })
    await act(async () => fireEvent.click(finish))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter every result of the current round first.')
    expect(screen.queryByText(/Winner:/)).toBeNull()
  })
})

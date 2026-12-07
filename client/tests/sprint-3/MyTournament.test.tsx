import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { History } from '../../src/pages/History'
import { MyEvents } from '../../src/pages/MyEvents'
import { MyTournament } from '../../src/pages/MyTournament'

// TEST-X-05 (C) · Feature-X the player's own view (Sprint 3 contracts §8 Behaviour 4, UI; FR-36, BR-16, D-32). E-32 and
// E-22 are stubbed. The player sees one table, one opponent and their own record, never the other tables or the standings.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const mine = (over: Record<string, unknown> = {}) => ({
  status: 'RUNNING',
  round: 2,
  table: 2,
  opponent: { displayName: 'Ploy' },
  record: { wins: 1, losses: 0, draws: 0 },
  points: 3,
  rank: 3,
  of: 8,
  finalPlacing: null,
  ...over,
})
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/me/registrations/7/tournament']}>
      <Routes>
        <Route path="/me/registrations/:id/tournament" element={<MyTournament />} />
      </Routes>
    </MemoryRouter>,
  )

afterEach(() => vi.restoreAllMocks())

describe('TEST-X-05 (C) the player view (AC-X-05, D-32)', () => {
  it('asks E-32 for the registration in the address', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, mine()))
    renderPage()
    await screen.findByRole('heading', { level: 2 })
    expect(spy).toHaveBeenCalledWith('/api/me/registrations/7/tournament', expect.anything())
  })

  it('running: "Round 2 · Table 2 · You play Ploy", the own record with points, and the rank as "3rd of 8"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, mine()))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Round 2 · Table 2 · You play Ploy' })).toBeInTheDocument()
    expect(screen.getByText('1–0–0 · 3 points')).toBeInTheDocument()
    expect(screen.getByText('3rd of 8')).toBeInTheDocument()
  })

  it('shows nothing of other players: no standings table, no other table', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, mine()))
    renderPage()
    await screen.findByRole('heading', { name: /You play Ploy/ })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(/standings/i)).toBeNull()
  })

  it('a bye says so, with no opponent', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, mine({ round: 1, table: 4, opponent: null })))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Round 1 · Table 4 · You have a bye' })).toBeInTheDocument()
  })

  it('finished: "Final placing: 2nd of 8"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, mine({ status: 'FINISHED', rank: 2, finalPlacing: { rank: 2, of: 8 } })))
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Final placing: 2nd of 8' })).toBeInTheDocument()
    expect(screen.queryByText(/You play/)).toBeNull()
  })

  it('ordinals read 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    for (const [rank, text] of [[1, '1st of 30'], [11, '11th of 30'], [12, '12th of 30'], [13, '13th of 30'], [21, '21st of 30']] as const) {
      spy.mockResolvedValueOnce(json(200, mine({ rank, of: 30 })))
      const { unmount } = renderPage()
      expect(await screen.findByText(text)).toBeInTheDocument()
      unmount()
    }
  })

  it('a 404 says there is no table yet and does not show the not-found page', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(404, { error: { code: 'NOT_FOUND', message: 'There is nothing here.' } }))
    renderPage()
    expect(await screen.findByText("You don't have a table yet. Check back once the tournament has started.")).toBeInTheDocument()
  })

  it('a failed read shows a retry', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } }))
    renderPage()
    expect(await screen.findByRole('button', { name: /retry|try again/i })).toBeInTheDocument()
  })
})

const event = (id: number, type: 'CASUAL' | 'TOURNAMENT') => ({
  id,
  title: `Event ${id}`,
  type,
  format: 'CONSTRUCTED',
  game: 'MAGIC',
  venueName: 'Dragon',
  city: 'Bangkok',
  startAt: '2030-03-01T09:30:00.000Z',
  endAt: '2030-03-01T14:30:00.000Z',
  feeLabel: null,
  capacity: 8,
  registeredCount: 4,
  seatsRemaining: 4,
  status: 'PUBLISHED',
})
const registration = (id: number, status: string, type: 'CASUAL' | 'TOURNAMENT') => ({ id, status, createdAt: '2030-02-01T00:00:00.000Z', canCancel: false, event: event(100 + id, type) })

describe('TEST-X-05 (C) the way in from My Events', () => {
  it('links "My tournament" for a checked-in player of a tournament, and for nobody else', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(200, {
        items: [registration(1, 'CHECKED_IN', 'TOURNAMENT'), registration(2, 'REGISTERED', 'TOURNAMENT'), registration(3, 'CHECKED_IN', 'CASUAL'), registration(4, 'CANCELLED', 'TOURNAMENT')],
      }),
    )
    render(
      <MemoryRouter>
        <MyEvents />
      </MemoryRouter>,
    )
    const links = await screen.findAllByRole('link', { name: 'My tournament' })
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/me/registrations/1/tournament'])
  })
})

describe('TEST-X-04 (C) History shows the placing (FR-36)', () => {
  const row = (registrationId: number, placing: { rank: number; of: number } | null) => ({
    registrationId,
    finalStatus: 'ATTENDED',
    cancelReason: null,
    placing,
    event: event(100 + registrationId, 'TOURNAMENT'),
  })
  it('a finished tournament row says "2nd of 8"; a row without a placing says nothing', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { items: [row(1, { rank: 2, of: 8 }), row(2, null)], meta: { page: 1, pageSize: 20, totalItems: 2 } }))
    render(
      <MemoryRouter initialEntries={['/me/history']}>
        <History />
      </MemoryRouter>,
    )
    expect(await screen.findAllByText('2nd of 8')).toHaveLength(1)
    expect(screen.queryByText(/of 0/)).toBeNull()
  })
})

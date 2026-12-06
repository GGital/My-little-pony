import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { History } from '../../src/pages/History'

// TEST-S-01 (C) and TEST-S-05 (C) · Feature-S participant history (Sprint 3 contracts §4 Behaviour 1–3, UI; UX-24;
// FR-25, BR-20). E-22 is stubbed. TEST-S-05 (E2E) is in e2e/sprint-3/journey.spec.ts.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type FinalStatus = 'ATTENDED' | 'NO_SHOW' | 'CANCELLED' | 'EVENT_CANCELLED'
const item = (id: number, title: string, finalStatus: FinalStatus, cancelReason: string | null = null) => ({
  registrationId: id,
  finalStatus,
  cancelReason,
  event: {
    id: 100 + id,
    title,
    type: 'CASUAL',
    format: 'CONSTRUCTED',
    game: 'MAGIC',
    venueName: 'Quantum Cards',
    city: 'Bangkok',
    startAt: '2030-02-20T05:00:00.000Z',
    endAt: '2030-02-20T09:00:00.000Z',
    feeLabel: null,
    capacity: 24,
    registeredCount: 10,
    seatsRemaining: 14,
    status: finalStatus === 'EVENT_CANCELLED' ? 'CANCELLED' : 'PUBLISHED',
  },
})
const page = (items: ReturnType<typeof item>[], p = 1, totalItems = items.length) => ({
  items,
  meta: { page: p, pageSize: 20, totalItems },
})

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/me/history']}>
      <Routes>
        <Route path="/me/history" element={<History />} />
        <Route path="/events" element={<h1>Find an Event page</h1>} />
      </Routes>
    </MemoryRouter>,
  )

afterEach(() => vi.restoreAllMocks())

describe('TEST-S-01 (C) the History tab (AC-S-01, FR-25, BR-20, UX-24)', () => {
  const four = () =>
    page([
      item(1, 'Cancelled before it started', 'CANCELLED'),
      item(2, 'Called off by the store', 'EVENT_CANCELLED', 'Store closed for repairs.'),
      item(3, 'Missed it', 'NO_SHOW'),
      item(4, 'Played it', 'ATTENDED'),
    ])

  it('asks E-22 and shows one event card per item, in the order the server sent', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, four()))
    renderPage()

    expect(await screen.findByText('Cancelled before it started')).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledWith('/api/me/history?page=1', expect.anything())
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['Cancelled before it started', 'Called off by the store', 'Missed it', 'Played it'])
  })

  it('shows each status as words: Attended, No-show, Cancelled, Event cancelled', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, four()))
    renderPage()
    await screen.findByText('Played it')

    const chipOf = (title: string) => within(screen.getByText(title).closest('article, li, div.event-card') as HTMLElement)
    expect(chipOf('Played it').getByText('Attended')).toBeInTheDocument()
    expect(chipOf('Missed it').getByText('No-show')).toBeInTheDocument()
    expect(chipOf('Cancelled before it started').getByText('Cancelled')).toBeInTheDocument()
    expect(chipOf('Called off by the store').getByText('Event cancelled')).toBeInTheDocument()
  })

  it('Attended has a check icon; the chips never rely on colour alone', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, four()))
    renderPage()
    await screen.findByText('Played it')

    const attended = screen.getByText('Attended').closest('.chip') as HTMLElement
    expect(attended).toHaveClass('chip--attended')
    expect(attended.querySelector('svg')).not.toBeNull()
    for (const word of ['Attended', 'No-show', 'Event cancelled']) {
      expect((screen.getByText(word).closest('.chip') as HTMLElement).textContent?.trim()).toBe(word)
    }
  })

  it('an Event cancelled row shows the organizer\'s reason; the other rows show none', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, four()))
    renderPage()
    await screen.findByText('Played it')

    expect(screen.getAllByText(/Store closed for repairs\./)).toHaveLength(1)
    const row = screen.getByText('Called off by the store').closest('article, li, div.event-card') as HTMLElement
    expect(within(row).getByText(/Store closed for repairs\./)).toBeInTheDocument()
  })

  it('the page has the History tab selected next to Find an Event and My Events', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, four()))
    renderPage()
    await screen.findByText('Played it')

    const nav = screen.getByRole('navigation', { name: 'Events' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Find an Event', 'My Events', 'History'])
  })
})

describe('TEST-S-05 (C) the empty state and the second page (AC-S-05, NFR-09)', () => {
  it('Nok has no history: "No past events yet" with a Find an Event link to /events', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, page([])))
    renderPage()

    expect(await screen.findByText('No past events yet')).toBeInTheDocument()
    // The tab and the empty state's button share the name; the button sits inside the empty state.
    const link = within(screen.getByTestId('empty-state')).getByRole('link', { name: 'Find an Event' })
    expect(link).toHaveAttribute('href', '/events')
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull()
  })

  it('Mint has 25 items: 20 on the first page, "1–20 of 25", and Next loads page 2 with "21–25 of 25"', async () => {
    const first = page(Array.from({ length: 20 }, (_, i) => item(i + 1, `Event ${i + 1}`, 'ATTENDED')), 1, 25)
    const second = page(Array.from({ length: 5 }, (_, i) => item(i + 21, `Event ${i + 21}`, 'NO_SHOW')), 2, 25)
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, first))
      .mockResolvedValueOnce(json(200, second))
    renderPage()

    await screen.findByText('Event 1')
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(20)
    expect(screen.getByText('1–20 of 25')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Event 21')
    expect(fetchSpy).toHaveBeenLastCalledWith('/api/me/history?page=2', expect.anything())
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(5)
    expect(screen.getByText('21–25 of 25')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })
})

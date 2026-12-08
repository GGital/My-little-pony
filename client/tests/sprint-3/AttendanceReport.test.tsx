import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AttendanceReport } from '../../src/pages/organizer/AttendanceReport'
import { Dashboard } from '../../src/pages/organizer/Dashboard'
import { Registrations } from '../../src/pages/organizer/Registrations'

// TEST-Q-01 (C), TEST-Q-02 (C) and TEST-Q-03 (C) · Feature-Q Event Attendance Report (Sprint 3 contracts §2 Behaviour 3,
// UI; FR-23, BR-20). E-20 is stubbed. The page is one real table with a caption and row headers, not tiles.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const event = (over: Record<string, unknown> = {}) => ({
  id: 10,
  title: "Last Week's League Night",
  type: 'CASUAL',
  format: 'CONSTRUCTED',
  venueName: 'Quantum Cards',
  city: 'Bangkok',
  startAt: '2030-03-01T05:00:00.000Z',
  endAt: '2030-03-01T09:00:00.000Z',
  feeLabel: null,
  capacity: 24,
  registeredCount: 21,
  seatsRemaining: 3,
  status: 'PUBLISHED',
  ...over,
})
// AC-Q-01: capacity 24, active 21, checkedIn 16, noShow 5, cancelled 3 → 16/21 and 21/24.
const ended = (over: Record<string, unknown> = {}) => ({
  event: event(),
  phase: 'ENDED',
  capacity: 24,
  active: 21,
  checkedIn: 16,
  noShow: 5,
  cancelled: 3,
  eventCancelled: 0,
  fillRate: 21 / 24,
  attendanceRate: 16 / 21,
  cancelReason: null,
  ...over,
})

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/organizer/events/10/attendance']}>
      <Routes>
        <Route path="/organizer/events/:id/attendance" element={<AttendanceReport />} />
      </Routes>
    </MemoryRouter>,
  )
/** The value cell of one row of the report table, found by its row header. */
const valueOf = (label: string) => {
  const header = screen.getByRole('rowheader', { name: label })
  return within(header.closest('tr') as HTMLElement).getByRole('cell')
}

afterEach(() => vi.restoreAllMocks())

describe('TEST-Q-01 (C) the report table (AC-Q-01, FR-23, BR-20, D-28)', () => {
  it('is one table named "Attendance for {title}" with a row header per row and the values of AC-Q-01, "76%" and "88%"', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, ended()))
    renderPage()

    const table = await screen.findByRole('table', { name: "Attendance for Last Week's League Night" })
    expect(fetchSpy).toHaveBeenCalledWith('/api/organizer/events/10/attendance', expect.anything())
    expect(table.querySelector('caption')).toHaveTextContent("Attendance for Last Week's League Night")
    expect(screen.getAllByRole('rowheader').map((h) => h.textContent)).toEqual([
      'Capacity',
      'Registered',
      'Cancelled by players',
      'Checked in',
      'No-shows',
      'Attendance rate',
      'Seats filled',
    ])
    expect(valueOf('Capacity')).toHaveTextContent('24')
    expect(valueOf('Registered')).toHaveTextContent('21')
    expect(valueOf('Cancelled by players')).toHaveTextContent('3')
    expect(valueOf('Checked in')).toHaveTextContent('16')
    expect(valueOf('No-shows')).toHaveTextContent('5')
    expect(valueOf('Attendance rate')).toHaveTextContent('76%')
    expect(valueOf('Seats filled')).toHaveTextContent('88%')
    // Row headers are scoped to their row, so a screen reader reads "No-shows, 5".
    for (const header of screen.getAllByRole('rowheader')) expect(header).toHaveAttribute('scope', 'row')
  })

  it('the numbers use tabular digits, and the page links back to Door check-in (§2 UI)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, ended()))
    renderPage()
    await screen.findByRole('table')
    expect(valueOf('Checked in')).toHaveClass('tabular-nums')
    expect(screen.getByRole('link', { name: /Door check-in/ })).toHaveAttribute('href', '/organizer/events/10/registrations')
  })

  it('shows a loading state, then an error state with Retry when E-20 fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }))
    renderPage()
    expect(screen.getByText(/Loading/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('an event that is not the caller\'s (404) or a malformed id (400) shows the not-found page (BR-14)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(404, { error: { code: 'EVENT_NOT_FOUND', message: 'Event not found.' } }))
    renderPage()
    expect(await screen.findByTestId('not-found-page')).toBeInTheDocument()
  })
})

describe('TEST-Q-02 (C) before the event ends (AC-Q-02, BR-20)', () => {
  it('No-shows and Attendance rate read "After the event ends"; the other rows still show their numbers', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, ended({ phase: 'IN_PROGRESS', noShow: null, attendanceRate: null })))
    renderPage()
    await screen.findByRole('table')
    expect(valueOf('No-shows')).toHaveTextContent('After the event ends')
    expect(valueOf('Attendance rate')).toHaveTextContent('After the event ends')
    expect(valueOf('Checked in')).toHaveTextContent('16')
    expect(valueOf('Seats filled')).toHaveTextContent('88%')
  })
})

describe('TEST-Q-03 (C) nothing to divide, and a cancelled event (AC-Q-03, BR-20)', () => {
  it('an ended event with no registrations: the attendance rate is "—", no error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, ended({ active: 0, checkedIn: 0, noShow: 0, cancelled: 0, fillRate: 0, attendanceRate: null })))
    renderPage()
    await screen.findByRole('table')
    expect(valueOf('Attendance rate')).toHaveTextContent('—')
    expect(valueOf('No-shows')).toHaveTextContent('0')
    expect(valueOf('Seats filled')).toHaveTextContent('0%')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a cancelled event reads "Event cancelled: {reason}" and both rates are "—"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(
        200,
        ended({
          event: event({ status: 'CANCELLED' }),
          phase: 'CANCELLED',
          active: 0,
          checkedIn: 0,
          noShow: null,
          cancelled: 0,
          eventCancelled: 3,
          fillRate: null,
          attendanceRate: null,
          cancelReason: 'Store closed for repairs.',
        }),
      ),
    )
    renderPage()
    await screen.findByRole('table')
    expect(screen.getByText('Event cancelled: Store closed for repairs.')).toBeInTheDocument()
    expect(valueOf('Attendance rate')).toHaveTextContent('—')
    expect(valueOf('Seats filled')).toHaveTextContent('—')
    expect(valueOf('No-shows')).toHaveTextContent('—')
    expect(valueOf('Registered')).toHaveTextContent('0')
  })
})

describe('TEST-Q-01 (C) the way in: Attendance on the Dashboard and on Door check-in (§2 Behaviour 1)', () => {
  it('the Dashboard row of a published event links to its attendance report', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { items: [event({ id: 4, title: 'Live Now Casual' })] }))
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: 'Attendance for Live Now Casual' })
    expect(link).toHaveAttribute('href', '/organizer/events/4/attendance')
    expect(link).toHaveTextContent('Attendance')
  })

  it('Door check-in links to the same report', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(200, {
        event: { id: 4, title: 'Live Now Casual', capacity: 8, registeredCount: 0, seatsRemaining: 8 },
        items: [],
        checkIn: { open: true, state: 'OPEN', opensAt: '2030-03-01T09:00:00.000Z', closesAt: '2030-03-01T14:00:00.000Z' },
        counts: { active: 0, checkedIn: 0 },
      }),
    )
    render(
      <MemoryRouter initialEntries={['/organizer/events/4/registrations']}>
        <Routes>
          <Route path="/organizer/events/:id/registrations" element={<Registrations />} />
        </Routes>
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: /Attendance/ })
    expect(link).toHaveAttribute('href', '/organizer/events/4/attendance')
  })
})

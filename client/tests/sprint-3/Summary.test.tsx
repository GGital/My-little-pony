import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Summary } from '../../src/pages/organizer/Summary'

// TEST-R-05 (C) · Feature-R Organizer Attendance Summary page (Sprint 3 contracts §3 Behaviour 1 and 3, UI; AC-R-05,
// FR-24, NFR-10). E-21 is stubbed. Two real tables with captions; the dates are native date inputs with labels; the URL
// holds `from` and `to`. The browser clock is faked: the default range is "the last 30 days up to today (Bangkok)".
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// 17:00 Bangkok on 20 Nov 2026; 30 days up to and including today start on 22 Oct.
const NOW = new Date('2026-11-20T10:00:00.000Z')
const DEFAULT_FROM = '2026-10-22'
const DEFAULT_TO = '2026-11-20'

const SUMMARY = {
  from: DEFAULT_FROM,
  to: DEFAULT_TO,
  events: 4,
  cancelledEvents: 1,
  registrations: 17,
  checkIns: 11,
  averageFillRate: 0.625,
  attendanceRate: 11 / 15,
  rows: [
    { id: 12, title: "Last Week's League Night", startAt: '2026-11-13T12:00:00.000Z', phase: 'ENDED', fillRate: 0.75, attendanceRate: 5 / 6 },
    { id: 14, title: 'Friday Night Constructed', startAt: '2026-11-27T12:00:00.000Z', phase: 'UPCOMING', fillRate: 0.25, attendanceRate: null },
  ],
}
const EMPTY = { from: DEFAULT_FROM, to: DEFAULT_TO, events: 0, cancelledEvents: 0, registrations: 0, checkIns: 0, averageFillRate: null, attendanceRate: null, rows: [] }

/** Shows where the router is, so a test can read the URL the page leaves behind. */
const Where: React.FC = () => {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}
const renderPage = (url = '/organizer/summary') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/organizer/summary" element={<Summary />} />
        <Route path="/organizer/events/:id/attendance" element={<p>Event report</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  )
/** The value cell of one row of the summary table, found by its row header. */
const valueOf = (label: string) => {
  const header = screen.getByRole('rowheader', { name: label })
  return within(header.closest('tr') as HTMLElement).getByRole('cell')
}
const lastFetchUrl = (spy: ReturnType<typeof vi.spyOn>) => String(spy.mock.calls.at(-1)?.[0])

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TEST-R-05 (C) the form (AC-R-05)', () => {
  it('has two labelled date inputs, defaulting to the last 30 days up to today in Bangkok, and a Show summary button', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()

    const from = screen.getByLabelText('From') as HTMLInputElement
    const to = screen.getByLabelText('To') as HTMLInputElement
    expect(from).toHaveAttribute('type', 'date')
    expect(to).toHaveAttribute('type', 'date')
    expect(from.value).toBe(DEFAULT_FROM)
    expect(to.value).toBe(DEFAULT_TO)
    expect(screen.getByRole('button', { name: 'Show summary' })).toBeInTheDocument()
    await screen.findByRole('table', { name: /Summary/ })
  })

  it('"today" is the Bangkok date, not the browser\'s: 23:30 Bangkok on 20 Nov is still the 20th, and 00:30 on the 21st is the 21st', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    vi.setSystemTime(new Date('2026-11-20T16:30:00.000Z')) // 23:30 in Bangkok
    const first = renderPage()
    expect((screen.getByLabelText('To') as HTMLInputElement).value).toBe('2026-11-20')
    first.unmount()

    vi.setSystemTime(new Date('2026-11-20T17:30:00.000Z')) // 00:30 on the 21st in Bangkok
    renderPage()
    expect((screen.getByLabelText('To') as HTMLInputElement).value).toBe('2026-11-21')
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('2026-10-23')
  })

  it('asks E-21 for the default range as soon as it opens', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    await screen.findByRole('table', { name: /Summary/ })
    expect(lastFetchUrl(fetchSpy)).toBe(`/api/organizer/summary?from=${DEFAULT_FROM}&to=${DEFAULT_TO}`)
  })

  it('changing the dates and submitting asks E-21 for them and puts them in the URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    await screen.findByRole('table', { name: /Summary/ })

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show summary' }))

    await waitFor(() => expect(lastFetchUrl(fetchSpy)).toBe('/api/organizer/summary?from=2026-11-01&to=2026-11-30'))
    expect(screen.getByTestId('where')).toHaveTextContent('/organizer/summary?from=2026-11-01&to=2026-11-30')
  })

  it('opens with the dates already in the URL: the inputs show them and E-21 is asked for them, not for the default', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage('/organizer/summary?from=2026-01-05&to=2026-02-06')
    expect((screen.getByLabelText('From') as HTMLInputElement).value).toBe('2026-01-05')
    expect((screen.getByLabelText('To') as HTMLInputElement).value).toBe('2026-02-06')
    await screen.findByRole('table', { name: /Summary/ })
    expect(lastFetchUrl(fetchSpy)).toBe('/api/organizer/summary?from=2026-01-05&to=2026-02-06')
  })
})

describe('TEST-R-05 (C) the two tables (AC-R-05, FR-24, NFR-10)', () => {
  it('the summary is a table with a caption naming the range and a row header per figure: 4, 1, 17, 11, "63%" and "73%"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()

    const table = await screen.findByRole('table', { name: `Summary from ${DEFAULT_FROM} to ${DEFAULT_TO}` })
    expect(table.querySelector('caption')).toHaveTextContent(`Summary from ${DEFAULT_FROM} to ${DEFAULT_TO}`)
    expect(within(table).getAllByRole('rowheader').map((h) => h.textContent)).toEqual([
      'Events',
      'Cancelled',
      'Registrations',
      'Check-ins',
      'Average seats filled',
      'Attendance rate',
    ])
    expect(valueOf('Events')).toHaveTextContent('4')
    expect(valueOf('Cancelled')).toHaveTextContent('1')
    expect(valueOf('Registrations')).toHaveTextContent('17')
    expect(valueOf('Check-ins')).toHaveTextContent('11')
    expect(valueOf('Average seats filled')).toHaveTextContent('63%') // 0.625 rounds half up
    expect(valueOf('Attendance rate')).toHaveTextContent('73%') // 11/15 = 0.7333
    for (const header of within(table).getAllByRole('rowheader')) expect(header).toHaveAttribute('scope', 'row')
  })

  it('the per-event table has a caption, column headers, one row per event in the order sent, and each title links to its report', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()

    const table = await screen.findByRole('table', { name: 'Events in this range' })
    expect(table.querySelector('caption')).toHaveTextContent('Events in this range')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Event', 'Starts', 'Seats filled', 'Attendance rate'])
    for (const header of within(table).getAllByRole('columnheader')) expect(header).toHaveAttribute('scope', 'col')

    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    const first = within(rows[0]!)
    expect(first.getByRole('link', { name: "Last Week's League Night" })).toHaveAttribute('href', '/organizer/events/12/attendance')
    expect(rows[0]).toHaveTextContent('75%')
    expect(rows[0]).toHaveTextContent('83%') // 5/6 rounds to 83
    // An upcoming event has no attendance rate yet: "—", never 0%.
    expect(within(rows[1]!).getByRole('link', { name: 'Friday Night Constructed' })).toHaveAttribute('href', '/organizer/events/14/attendance')
    expect(rows[1]).toHaveTextContent('25%')
    expect(rows[1]).toHaveTextContent('—')
    expect(rows[1]).not.toHaveTextContent('0%')
  })

  it('shows each start in Bangkok time, whatever the browser\'s zone: 12:00Z is 19:00 on the 13th', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    const table = await screen.findByRole('table', { name: 'Events in this range' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(/13 Nov/)
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('19:00')
  })

  it('the per-event table sits in its own scroll box, so a phone scrolls the box and never the page (§3 UI)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    const table = await screen.findByRole('table', { name: 'Events in this range' })
    expect(table.closest('.table-scroll')).not.toBeNull()
  })

  it('the figures use tabular digits', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    await screen.findByRole('table', { name: /Summary/ })
    expect(valueOf('Events')).toHaveClass('tabular-nums')
  })
})

describe('TEST-R-05 (C) an empty range and the errors (AC-R-03)', () => {
  it('a range with no events shows 0 and "—" in the summary and says so instead of an empty table', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, EMPTY))
    renderPage()
    await screen.findByRole('table', { name: /Summary/ })
    expect(valueOf('Events')).toHaveTextContent('0')
    expect(valueOf('Registrations')).toHaveTextContent('0')
    expect(valueOf('Average seats filled')).toHaveTextContent('—')
    expect(valueOf('Attendance rate')).toHaveTextContent('—')
    expect(screen.queryByRole('table', { name: 'Events in this range' })).not.toBeInTheDocument()
    expect(screen.getByText('No events start in this range.')).toBeInTheDocument()
  })

  it('a 400 on a key shows its message under that field, tied to the input, and no tables', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(400, { error: { code: 'VALIDATION_FAILED', message: 'Some details need fixing.', details: [{ field: 'to', message: 'Choose at most one year.' }] } }),
    )
    renderPage('/organizer/summary?from=2020-01-01&to=2026-01-01')

    const message = await screen.findByText('Choose at most one year.')
    const to = screen.getByLabelText('To')
    expect(to).toHaveAttribute('aria-invalid', 'true')
    expect(to.getAttribute('aria-describedby')).toBe(message.id)
    expect(screen.getByLabelText('From')).not.toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('a start date after the end date is caught before asking: the message sits under "To" and E-21 is not called again', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, SUMMARY))
    renderPage()
    await screen.findByRole('table', { name: /Summary/ })
    const calls = fetchSpy.mock.calls.length

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show summary' }))

    expect(await screen.findByText('The end date must be on or after the start date.')).toBeInTheDocument()
    expect(fetchSpy.mock.calls.length).toBe(calls)
  })

  it('a failed request shows the error with a Try again that asks again', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } }))
      .mockResolvedValueOnce(json(200, SUMMARY))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('table', { name: /Summary/ })).toBeInTheDocument()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })
})

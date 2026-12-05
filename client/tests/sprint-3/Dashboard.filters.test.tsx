import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { Dashboard } from '../../src/pages/organizer/Dashboard'
import type { EventSummary } from '../../src/api/types'

// TEST-Y-03 (C) · Feature-Y organizer Dashboard filters (Sprint 3 contracts §8a Behaviour 1 … 6; AC-Y-03, FR-07, NFR-09,
// NFR-10). E-07 is stubbed with `phase` as the server now sends it. The browser clock is faked only to choose the dates of
// the presets: Saturday 5 Dec 2026, 12:00 in Bangkok.
const NOW = new Date('2026-12-05T05:00:00.000Z')
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Row = EventSummary & { phase: 'DRAFT' | 'UPCOMING' | 'IN_PROGRESS' | 'ENDED' | 'CANCELLED' }
let n = 0
const row = (title: string, startAt: string, over: Partial<Row> = {}): Row => {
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
  }
}
const ITEMS: Row[] = [
  row("Last Week's League Night", '2026-11-28T12:00:00.000Z', { phase: 'ENDED' }),
  row('Swiss Demo Cup', '2026-12-05T09:00:00.000Z', { phase: 'IN_PROGRESS', type: 'TOURNAMENT', game: 'YUGIOH', seatsRemaining: 0, registeredCount: 10 }),
  row('Friday Night Constructed', '2026-12-11T12:00:00.000Z', { seatsRemaining: 2, registeredCount: 8 }),
  row('Cancelled Sealed', '2026-12-12T12:00:00.000Z', { status: 'CANCELLED', phase: 'CANCELLED', type: 'RELEASE', game: 'ONE_PIECE' }),
  row('Prerelease Planning', '2026-12-20T10:00:00.000Z', { status: 'DRAFT', phase: 'DRAFT', type: 'RELEASE', game: 'POKEMON', seatsRemaining: 10, registeredCount: 0 }),
]

const Where: React.FC = () => {
  const { pathname, search } = useLocation()
  return <output data-testid="where">{pathname + search}</output>
}
const renderPage = (url = '/organizer') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Dashboard />
      <Where />
    </MemoryRouter>,
  )
const stub = (items: Row[] = ITEMS) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { items }))
const shown = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const count = () => screen.getByTestId('result-count').textContent
const form = () => screen.getByRole('search', { name: 'Filter your events' })
const pick = (label: string, value: string) => fireEvent.change(within(form()).getByLabelText(label), { target: { value } })

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TEST-Y-03 (C) the filter form (AC-Y-03, NFR-10)', () => {
  it('is a search landmark named "Filter your events" with a visible label on every control', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    const f = form()
    for (const label of ['Search', 'Status', 'Game', 'Event type', 'From', 'To', 'Sort by']) expect(within(f).getByLabelText(label)).toBeInTheDocument()
    expect(within(f).getByLabelText('From')).toHaveAttribute('type', 'date')
    expect(within(f).getByLabelText('To')).toHaveAttribute('type', 'date')
    for (const name of ['This week', 'This month', 'Next 30 days', 'Past']) expect(within(f).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
    expect(within(f).queryByRole('button', { name: /apply|search|submit/i })).not.toBeInTheDocument() // filters apply as they change
  })

  it('offers the six statuses in the Status select', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    const options = within(within(form()).getByLabelText('Status')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['All statuses', 'Draft', 'Published (all)', 'Upcoming', 'In progress', 'Ended', 'Cancelled'])
  })

  it('shows every event and "Showing 5 of 5 events" with no filters, and no chips', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    expect(shown()).toHaveLength(5)
    expect(count()).toBe('Showing 5 of 5 events')
    expect(screen.queryByLabelText('Active filters')).not.toBeInTheDocument()
  })

  it('with no events at all it keeps "Create your first event" and shows no filter form', async () => {
    stub([])
    renderPage()
    expect(await screen.findByText('Create your first event')).toBeInTheDocument()
    expect(screen.queryByRole('search')).not.toBeInTheDocument()
  })

  it('the count follows the filter: one match of five is "Showing 1 of 5 events"', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Status', 'DRAFT')
    expect(count()).toBe('Showing 1 of 5 events')
    pick('Status', 'IN_PROGRESS')
    expect(count()).toBe('Showing 1 of 5 events')
  })
})

describe('TEST-Y-03 (C) filtering as the controls change (AC-Y-03)', () => {
  it('Status: Draft keeps only the draft, with a chip and the URL', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Status', 'DRAFT')
    expect(shown()).toEqual(['Prerelease Planning'])
    expect(within(screen.getByLabelText('Active filters')).getByText('Status: Draft')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('/organizer?status=DRAFT')
  })

  it('Status: Published (all) keeps the three live phases', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Status', 'PUBLISHED')
    expect(shown()).toEqual(["Last Week's League Night", 'Swiss Demo Cup', 'Friday Night Constructed'])
  })

  it('typing in Search filters by title as you type, and the chip says what is matched', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    fireEvent.change(within(form()).getByLabelText('Search'), { target: { value: 'swiss' } })
    expect(shown()).toEqual(['Swiss Demo Cup'])
    expect(screen.getByText('Matching: swiss')).toBeInTheDocument()
  })

  it('Game and Event type combine', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Event type', 'RELEASE')
    expect(shown()).toEqual(['Cancelled Sealed', 'Prerelease Planning'])
    pick('Game', 'POKEMON')
    expect(shown()).toEqual(['Prerelease Planning'])
    const chips = screen.getByLabelText('Active filters')
    expect(within(chips).getByText('Type: Release')).toBeInTheDocument()
    expect(within(chips).getByText('Game: Pokémon TCG')).toBeInTheDocument()
  })

  it('a preset fills From and To, shows as pressed, and filters by the Bangkok day of the start', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    fireEvent.click(within(form()).getByRole('button', { name: 'This week' })) // Mon 30 Nov … Sun 6 Dec
    expect((within(form()).getByLabelText('From') as HTMLInputElement).value).toBe('2026-11-30')
    expect((within(form()).getByLabelText('To') as HTMLInputElement).value).toBe('2026-12-06')
    expect(within(form()).getByRole('button', { name: 'This week' })).toHaveAttribute('aria-pressed', 'true')
    expect(shown()).toEqual(['Swiss Demo Cup'])

    fireEvent.click(within(form()).getByRole('button', { name: 'This month' }))
    expect(shown()).toEqual(['Swiss Demo Cup', 'Friday Night Constructed', 'Cancelled Sealed', 'Prerelease Planning'])
    expect(within(form()).getByRole('button', { name: 'This week' })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(within(form()).getByRole('button', { name: 'Past' }))
    expect(shown()).toEqual(["Last Week's League Night"])
    expect((within(form()).getByLabelText('From') as HTMLInputElement).value).toBe('')
    expect((within(form()).getByLabelText('To') as HTMLInputElement).value).toBe('2026-12-04')
  })

  it('editing a date by hand clears the pressed preset', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    fireEvent.click(within(form()).getByRole('button', { name: 'This month' }))
    fireEvent.change(within(form()).getByLabelText('To'), { target: { value: '2026-12-20' } })
    expect(within(form()).getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('Sort by Start, latest first reverses the cards; Fewest seats left puts the full event first', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Sort by', 'start-desc')
    expect(shown()[0]).toBe('Prerelease Planning')
    pick('Sort by', 'seats')
    expect(shown()[0]).toBe('Swiss Demo Cup')
    expect(screen.getByTestId('where')).toHaveTextContent('sort=seats')
  })

  it('a card shows "In progress" or "Ended" instead of "Published" when that is its phase; an upcoming one still reads "Published"', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    const card = (title: string) => screen.getByText(title).closest('.event-card') as HTMLElement
    expect(within(card('Swiss Demo Cup')).getByText('In progress')).toBeInTheDocument()
    expect(within(card("Last Week's League Night")).getByText('Ended')).toBeInTheDocument()
    expect(within(card('Friday Night Constructed')).getByText('Published')).toBeInTheDocument()
  })
})

describe('TEST-Y-03 (C) chips, Clear all and the empty result (AC-Y-03, NFR-09)', () => {
  it('removing one chip drops only that filter; Clear all drops them all', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    pick('Event type', 'RELEASE')
    pick('Game', 'POKEMON')
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Game: Pokémon TCG' }))
    expect(shown()).toEqual(['Cancelled Sealed', 'Prerelease Planning'])
    expect((within(form()).getByLabelText('Game') as HTMLSelectElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(shown()).toHaveLength(5)
    expect(screen.queryByLabelText('Active filters')).not.toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/organizer$/)
  })

  it('when nothing matches: "No events match these filters" and Clear filters, with the form and the count still there', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    fireEvent.change(within(form()).getByLabelText('Search'), { target: { value: 'zzz' } })
    expect(screen.getByRole('heading', { name: 'No events match these filters' })).toBeInTheDocument()
    expect(screen.queryByText('Create your first event')).not.toBeInTheDocument()
    expect(count()).toBe('Showing 0 of 5 events')
    expect(form()).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(shown()).toHaveLength(5)
  })

  it('a start date after the end date shows the message under To, ties it to the input, and does not apply the dates', async () => {
    stub()
    renderPage()
    await screen.findByText('Swiss Demo Cup')
    fireEvent.change(within(form()).getByLabelText('From'), { target: { value: '2026-12-10' } })
    fireEvent.change(within(form()).getByLabelText('To'), { target: { value: '2026-12-01' } })
    const message = screen.getByText('The end date must be on or after the start date.')
    const to = within(form()).getByLabelText('To')
    expect(to).toHaveAttribute('aria-invalid', 'true')
    expect(to.getAttribute('aria-describedby')).toBe(message.id)
    expect(shown()).toHaveLength(5)
  })
})

describe('TEST-Y-03 (C) the URL (AC-Y-03)', () => {
  it('opens with the filters already in the URL: the controls show them and the list is filtered, with one request to E-07', async () => {
    const spy = stub()
    renderPage('/organizer?status=DRAFT&q=pre&sort=title')
    await screen.findByText('Prerelease Planning')
    expect((within(form()).getByLabelText('Status') as HTMLSelectElement).value).toBe('DRAFT')
    expect((within(form()).getByLabelText('Search') as HTMLInputElement).value).toBe('pre')
    expect((within(form()).getByLabelText('Sort by') as HTMLSelectElement).value).toBe('title')
    expect(shown()).toEqual(['Prerelease Planning'])
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('/api/organizer/events', expect.objectContaining({ method: 'GET' }))
  })

  it('a value the page does not know is ignored', async () => {
    stub()
    renderPage('/organizer?status=BOGUS&sort=random')
    await screen.findByText('Swiss Demo Cup')
    expect(shown()).toHaveLength(5)
  })
})

describe('TEST-Y-03 (C) Publish from a filtered list (AC-Y-03, Behaviour 6)', () => {
  it('under Status: Draft the published row leaves the list, the notice shows, and focus moves to the count', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) =>
      init?.method === 'POST' ? json(200, { ...ITEMS[4], status: 'PUBLISHED' }) : json(200, { items: ITEMS }),
    )
    renderPage('/organizer?status=DRAFT')
    const publish = await screen.findByRole('button', { name: 'Publish Prerelease Planning' })
    publish.focus()
    fireEvent.click(publish)

    expect(await screen.findByText('Your event is live.')).toBeInTheDocument()
    await waitFor(() => expect(shown()).toEqual([]))
    expect(screen.getByRole('heading', { name: 'No events match these filters' })).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByTestId('result-count'))
    expect(count()).toBe('Showing 0 of 5 events')
  })

  it('under All statuses the row stays and reads Published', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) =>
      init?.method === 'POST' ? json(200, { ...ITEMS[4], status: 'PUBLISHED' }) : json(200, { items: ITEMS }),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Publish Prerelease Planning' }))
    await screen.findByText('Your event is live.')
    const card = screen.getByText('Prerelease Planning').closest('.event-card') as HTMLElement
    expect(within(card).getByText('Published')).toBeInTheDocument()
    pick('Status', 'UPCOMING')
    expect(shown()).toContain('Prerelease Planning')
  })
})

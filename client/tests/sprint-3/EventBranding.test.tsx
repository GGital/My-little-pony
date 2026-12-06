import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { EventDetail as EventDetailType, EventSummary } from '../../src/api/types'
import { EventCard } from '../../src/components/EventCard'
import { EventDetail } from '../../src/pages/EventDetail'

// TEST-V-05 (C) · AC-V-05, FR-30, FR-31 (Sprint 3 contracts §6 Behaviour 5, UI; design-direction §5.4): the event page and the
// list show the store's logo and the event's banner, or initials and the playmat. Both are decorative, and no text belongs
// in a banner: the title is set below it. The page follows the Store Branding prototype: the logo overlaps the banner, and
// the seats and the register button are one card.
const LOGO = 'http://localhost:3000/media/logos/11111111-1111-1111-1111-111111111111.webp'
const BANNER = 'http://localhost:3000/media/banners/33333333-3333-3333-3333-333333333333.webp'

const event = (over: Partial<EventDetailType> = {}): EventDetailType => ({
  id: 1,
  title: 'Friday Night Constructed',
  type: 'CASUAL',
  format: 'CONSTRUCTED',
  venueName: 'Quantum Cards',
  venueAddress: '1631 Kanchanaphisek Rd, Bang Khae, Bangkok 10160',
  city: 'Bangkok',
  startAt: '2030-11-27T10:00:00.000Z',
  endAt: '2030-11-27T14:00:00.000Z',
  feeLabel: 'THB 250',
  structureNote: '4 rounds · Best of 1',
  contact: '',
  description: 'Bring a legal constructed deck.',
  capacity: 24,
  registeredCount: 3,
  seatsRemaining: 21,
  status: 'PUBLISHED',
  registrationDeadline: '2030-11-27T08:00:00.000Z',
  organizer: { displayName: 'Quantum Cards' },
  hasStarted: false,
  viewer: { action: 'REGISTER', registrationId: null },
  store: { displayName: 'Quantum Cards', logoUrl: null },
  bannerUrl: null,
  ...over,
})
const renderPage = (e: EventDetailType) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify(e), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  return render(
    <MemoryRouter initialEntries={['/events/1']}>
      <Routes>
        <Route path="/events/:id" element={<EventDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}
const banner = () => screen.getByTestId('event-banner')

afterEach(() => vi.restoreAllMocks())

describe('TEST-V-05 (C) without a banner and a logo: the playmat and the initials (AC-V-05)', () => {
  it('shows the playmat pattern in the banner place, with no picture, and "QC" as the logo', async () => {
    renderPage(event())
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(within(banner()).getByTestId('playmat')).toBeInTheDocument()
    expect(banner().querySelector('img')).toBeNull()
    const logo = document.querySelector('.store-logo--lg')!
    expect(logo).toHaveTextContent('QC')
    expect(logo.querySelector('img')).toBeNull()
  })

  it('the playmat carries no game or publisher name, and nothing in the banner can be read', async () => {
    renderPage(event())
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(banner().textContent).toBe('')
  })

  it('the banner and the logo are hidden from assistive technology, and the page exposes no image', async () => {
    renderPage(event())
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(banner()).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.store-logo--lg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryAllByRole('img')).toEqual([])
  })

  it.each([
    ['Quantum Cards', 'QC'],
    ["Dragon's Den", 'DD'],
    ['Mint', 'MI'],
    ['  the  card   table ', 'TC'],
  ])('the initials of "%s" are %s', async (name, initials) => {
    renderPage(event({ store: { displayName: name, logoUrl: null } }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(document.querySelector('.store-logo--lg')).toHaveTextContent(initials)
  })
})

describe('TEST-V-05 (C) with a banner and a logo (AC-V-02, AC-V-01)', () => {
  it('draws the banner picture and the logo picture, both with empty alt text', async () => {
    renderPage(event({ bannerUrl: BANNER, store: { displayName: 'Quantum Cards', logoUrl: LOGO } }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    const bannerImg = banner().querySelector('img')!
    expect(bannerImg).toHaveAttribute('src', BANNER)
    expect(bannerImg).toHaveAttribute('alt', '')
    expect(within(banner()).queryByTestId('playmat')).not.toBeInTheDocument()
    const logoImg = document.querySelector('.store-logo--lg img')!
    expect(logoImg).toHaveAttribute('src', LOGO)
    expect(logoImg).toHaveAttribute('alt', '')
    expect(document.querySelector('.store-logo--lg')).not.toHaveTextContent('QC')
  })

  it('a banner with no logo, and a logo with no banner, each fall back on their own', async () => {
    const first = renderPage(event({ bannerUrl: BANNER }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(banner().querySelector('img')).toHaveAttribute('src', BANNER)
    expect(document.querySelector('.store-logo--lg')).toHaveTextContent('QC')
    first.unmount()
    vi.restoreAllMocks()
    renderPage(event({ store: { displayName: 'Quantum Cards', logoUrl: LOGO } }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(within(banner()).getByTestId('playmat')).toBeInTheDocument()
    expect(document.querySelector('.store-logo--lg img')).toHaveAttribute('src', LOGO)
  })

  it('the banner comes first, then the logo, then the title: the title is set below the picture, never in it', async () => {
    renderPage(event({ bannerUrl: BANNER, store: { displayName: 'Quantum Cards', logoUrl: LOGO } }))
    const title = await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    const logo = document.querySelector('.store-logo--lg')!
    const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(banner(), logo)).toBe(true)
    expect(follows(logo, title)).toBe(true)
    expect(banner().contains(title)).toBe(false)
  })

  it('the host line sits below the title: "at Quantum Cards · Bangkok"', async () => {
    renderPage(event())
    const title = await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    const host = document.querySelector('.host')!
    expect(host).toHaveTextContent('at Quantum Cards · Bangkok')
    expect(!!(title.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  })
})

describe('TEST-V-05 (C) the action card: seats and the register button are one card (design-direction §5.4)', () => {
  it('"Seats", the count, the seat bar and REGISTER are inside one complementary region named "Registration"', async () => {
    renderPage(event())
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    const card = screen.getByRole('complementary', { name: 'Registration' })
    expect(within(card).getByRole('heading', { name: /^Seats/ })).toBeInTheDocument()
    expect(within(card).getByText('3 / 24')).toBeInTheDocument()
    expect(within(card).getByText('21 seats left')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'REGISTER' })).toBeInTheDocument()
    expect(within(card).getByText(/Player names are private\./)).toBeInTheDocument()
  })

  it('the facts row names the date, the time and when registration closes, without repeating the card', async () => {
    renderPage(event())
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    for (const term of ['Date', 'Time', 'Registration closes']) expect(screen.getByText(term, { selector: 'dt' })).toBeInTheDocument()
  })

  it('a registered player sees "REGISTERED" and Cancel registration in the same card', async () => {
    renderPage(event({ viewer: { action: 'REGISTERED', registrationId: 9, canCancel: true } }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    const card = screen.getByRole('complementary', { name: 'Registration' })
    expect(within(card).getByRole('button', { name: /REGISTERED/ })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Cancel registration' })).toBeInTheDocument()
  })

  it('the host section and the details stay below the card, in their own sections', async () => {
    renderPage(event({ store: { displayName: 'Quantum Cards', logoUrl: null, games: ['MAGIC'], contact: { phone: null, email: 'hello@quantumcards.example', website: null, line: null } } }))
    await screen.findByRole('heading', { name: 'Friday Night Constructed' })
    expect(screen.getByRole('heading', { name: 'Event details' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hosted by Quantum Cards' })).toBeInTheDocument()
  })
})

describe('TEST-V-05 (C) the logo in lists (design-direction §5.4: 32 px next to the venue)', () => {
  const summary = (over: Partial<EventSummary> = {}): EventSummary => ({
    id: 1,
    title: 'Friday Night Constructed',
    type: 'CASUAL',
    format: 'CONSTRUCTED',
    venueName: 'Quantum Cards',
    city: 'Bangkok',
    startAt: '2030-11-27T10:00:00.000Z',
    endAt: '2030-11-27T14:00:00.000Z',
    feeLabel: 'THB 250',
    capacity: 24,
    registeredCount: 3,
    seatsRemaining: 21,
    status: 'PUBLISHED',
    store: { displayName: 'Quantum Cards', logoUrl: null },
    ...over,
  })
  const renderCard = (e: EventSummary) =>
    render(
      <MemoryRouter>
        <EventCard event={e} to="/events/1" />
      </MemoryRouter>,
    )

  it('a card shows the small logo picture before the venue, hidden from assistive technology', () => {
    renderCard(summary({ store: { displayName: 'Quantum Cards', logoUrl: LOGO } }))
    const logo = document.querySelector('.event-card__venue .store-logo--sm')!
    expect(logo).toHaveAttribute('aria-hidden', 'true')
    expect(logo.querySelector('img')).toHaveAttribute('src', LOGO)
    expect(logo.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('without a logo the small tile shows the initials', () => {
    renderCard(summary())
    expect(document.querySelector('.event-card__venue .store-logo--sm')).toHaveTextContent('QC')
  })

  it('the venue text is unchanged, so a card still reads "Quantum Cards · Bangkok"', () => {
    renderCard(summary({ store: { displayName: 'Quantum Cards', logoUrl: LOGO } }))
    expect(document.querySelector('.event-card__venue')).toHaveTextContent('Quantum Cards · Bangkok')
  })
})

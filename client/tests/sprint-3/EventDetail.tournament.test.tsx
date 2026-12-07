import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { EventDetail } from '../../src/pages/EventDetail'
import type { EventDetail as EventDetailType } from '../../src/api/types'

// S3-11 review · Feature-X Behaviour 4 (contracts §8): the player view is linked from the event detail while the player has an entry.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const EVENT = {
  id: 11, title: 'Swiss Demo Cup', type: 'TOURNAMENT', format: 'SWISS', venueName: 'Dragon’s Den', venueAddress: '1 Main Rd',
  city: 'Bangkok', startAt: '2030-03-08T10:00:00.000Z', endAt: '2030-03-08T18:00:00.000Z', feeLabel: 'Free', capacity: 8,
  registeredCount: 4, seatsRemaining: 4, status: 'PUBLISHED', structureNote: '', contact: '', description: '',
  organizer: { displayName: 'Dragon’s Den' }, hasStarted: true, viewer: { action: 'REGISTERED', registrationId: 77, canCancel: false },
  game: 'POKEMON', store: { displayName: 'Dragon’s Den', logoUrl: null, games: ['POKEMON'], contact: {} },
} as unknown as EventDetailType

const renderEvent = (event: EventDetailType) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, event))
  render(
    <MemoryRouter initialEntries={['/events/11']}>
      <Routes>
        <Route path="/events/:id" element={<EventDetail />} />
      </Routes>
    </MemoryRouter>,
  )
}
afterEach(() => vi.restoreAllMocks())

describe('S3-11 the player view link on the event page', () => {
  it('links a registered player of a tournament to their view', async () => {
    renderEvent(EVENT)
    expect(await screen.findByRole('link', { name: 'My tournament' })).toHaveAttribute('href', '/me/registrations/77/tournament')
  })
  it('shows no link on a non-tournament event', async () => {
    renderEvent({ ...EVENT, type: 'RELEASE' } as EventDetailType)
    await screen.findByText('Swiss Demo Cup')
    expect(screen.queryByRole('link', { name: 'My tournament' })).not.toBeInTheDocument()
  })
})

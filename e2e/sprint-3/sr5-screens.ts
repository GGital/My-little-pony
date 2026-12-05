import { expect, type Page } from '@playwright/test'
import { EMAIL } from '../sprint-1/helpers'

// The main screens of SR-05 (contracts §9; STS TEST-SR5-02 and TEST-SR5-03), shared by a11y.spec.ts and
// responsive.spec.ts so both sweeps cover the same list. Seed ids: contracts §0.3 (Sprint 1 to 3).
// The organizer summary (S3-03) joined this list with S3-07, and the History tab (S3-04) with its own Issue: one line
// each, which brings the sweep to the 14 screens and 42 width checks of AC-SR5-03.
export type Screen = { name: string; path: string; as?: string; ready: (p: Page) => Promise<void> }

const heading = (name: string) => async (p: Page) => {
  await expect(p.getByRole('heading', { name, exact: true }).first()).toBeVisible()
}

const tableNamed = (name: RegExp) => async (p: Page) => {
  await expect(p.getByRole('table', { name })).toBeVisible()
}

export const SCREENS: Screen[] = [
  { name: 'find-an-event', path: '/events', ready: heading('Find an Event') },
  { name: 'event-detail-open', path: '/events/1', ready: heading('Friday Night Constructed') },
  { name: 'event-detail-registered', path: '/events/4', as: EMAIL.mint, ready: heading('Live Now Casual') }, // Mint is registered for EV-4
  {
    name: 'event-detail-cancelled',
    path: '/events/8', // EV-8 "Rainy Day Casual", cancelled in the seed
    as: EMAIL.mint,
    ready: async (p) => {
      await expect(p.getByText('Cancelled by the organizer: Store closed for flooding repairs.')).toBeVisible()
    },
  },
  { name: 'sign-in', path: '/login', ready: heading('Sign in') },
  { name: 'my-events', path: '/me/registrations', as: EMAIL.mint, ready: heading('My Events') },
  { name: 'history', path: '/me/history', as: EMAIL.mint, ready: heading('History') },
  { name: 'dashboard', path: '/organizer', as: EMAIL.quantum, ready: heading('Dashboard') },
  { name: 'create-event', path: '/organizer/events/new', as: EMAIL.quantum, ready: heading('Create an event') },
  { name: 'edit-event', path: '/organizer/events/1/edit', as: EMAIL.quantum, ready: heading('Edit event') },
  { name: 'door-check-in', path: '/organizer/events/1/registrations', as: EMAIL.quantum, ready: heading('Friday Night Constructed') },
  {
    name: 'attendance-report',
    path: '/organizer/events/10/attendance', // EV-10 has ended: the page with real numbers
    as: EMAIL.quantum,
    ready: async (p) => {
      await expect(p.getByRole('table')).toBeVisible()
    },
  },
  { name: 'organizer-summary', path: '/organizer/summary', as: EMAIL.quantum, ready: tableNamed(/^Summary from /) },
  { name: 'store-profile', path: '/organizer/store', as: EMAIL.quantum, ready: heading('Store profile') },
]

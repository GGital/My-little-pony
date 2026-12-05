import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AppShell } from '../../src/components/AppShell'
import { AuthProvider } from '../../src/auth/AuthContext'
import type { AuthUser } from '../../src/api/types'

// S3-06 (review of #130 and the user's request): "Store profile" is a link in the organizer's top bar, after Summary, where the
// logo card lives, instead of a small button on the dashboard. Players do not get it.
const show = (user: AuthUser) =>
  render(
    <AuthProvider initialStatus="signedIn" initialUser={user}>
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>
    </AuthProvider>,
  )

describe('Store profile in the top bar', () => {
  it('an organizer has it in the main navigation, between Summary and Create event', () => {
    show({ id: 1, displayName: 'Quantum Cards', email: 'o@x.example', role: 'ORGANIZER' })
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const labels = within(nav).getAllByRole('link').map((a) => a.textContent)
    expect(labels).toEqual(['Events', 'Dashboard', 'Summary', 'Store profile', '+ Create event'])
    expect(within(nav).getByRole('link', { name: 'Store profile' })).toHaveAttribute('href', '/organizer/store')
  })

  it('a participant does not', () => {
    show({ id: 7, displayName: 'Mint', email: 'm@x.example', role: 'PARTICIPANT' })
    expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name: 'Store profile' })).not.toBeInTheDocument()
  })
})

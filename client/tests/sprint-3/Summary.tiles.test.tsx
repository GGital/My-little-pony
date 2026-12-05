import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Summary } from '../../src/pages/organizer/Summary'

// TEST-Y-04 (C) · Feature-Y: the Summary figures are tiles, each label with its value in the same box (Sprint 3 contracts
// §8a Behaviour 7; AC-Y-04). jsdom has no layout, so this checks the structure the stylesheet lays out; the measured
// distances at three widths are the E2E half (e2e/sprint-3/s3-12-layout.spec.ts). The tables, captions and row headers
// of AC-R-05 are checked by Summary.test.tsx and must still pass.
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const NOW = new Date('2026-11-20T10:00:00.000Z')
const SUMMARY = {
  from: '2026-10-22',
  to: '2026-11-20',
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

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
const open = async (body: unknown = SUMMARY) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, body))
  render(
    <MemoryRouter initialEntries={['/organizer/summary']}>
      <Summary />
    </MemoryRouter>,
  )
  return screen.findByRole('table', { name: /^Summary from / })
}

describe('TEST-Y-04 (C) the figures are tiles (AC-Y-04)', () => {
  it('each of the six figures is one tile whose label comes first and whose value follows in the same box', async () => {
    const table = await open()
    expect(table).toHaveClass('sum__tiles')
    const tiles = within(table).getAllByRole('row')
    expect(tiles).toHaveLength(6)
    const expected: [string, string][] = [
      ['Events', '4'],
      ['Cancelled', '1'],
      ['Registrations', '17'],
      ['Check-ins', '11'],
      ['Average seats filled', '63%'],
      ['Attendance rate', '73%'],
    ]
    tiles.forEach((tile, i) => {
      expect(tile).toHaveClass('sum__tile')
      const [label, value] = expected[i]!
      const cells = [...tile.children]
      expect(cells).toHaveLength(2)
      expect(cells[0]).toHaveTextContent(label)
      expect(cells[0]).toHaveAttribute('scope', 'row')
      expect(cells[1]).toHaveTextContent(value)
      expect(cells[1]).toHaveClass('sum__value')
    })
  })

  it('an empty range reads 0 and "—" in the same tiles', async () => {
    const table = await open({ ...SUMMARY, events: 0, cancelledEvents: 0, registrations: 0, checkIns: 0, averageFillRate: null, attendanceRate: null, rows: [] })
    const tiles = within(table).getAllByRole('row')
    expect(tiles[0]).toHaveTextContent('Events0')
    expect(tiles[4]).toHaveTextContent('Average seats filled—')
    expect(tiles[5]).toHaveTextContent('Attendance rate—')
  })

  it('the per-event table hugs its columns instead of stretching, and a fill bar sits beside each seats-filled percentage', async () => {
    await open()
    const events = await screen.findByRole('table', { name: 'Events in this range' })
    expect(events).toHaveClass('sum__events')
    const rows = within(events).getAllByRole('row').slice(1)
    const bar = rows[0]!.querySelector('.sum__bar > span') as HTMLElement
    expect(bar).not.toBeNull()
    expect(bar.style.width).toBe('75%')
    expect(rows[0]!.querySelector('.sum__bar')).toHaveAttribute('aria-hidden', 'true')
    expect((rows[1]!.querySelector('.sum__bar > span') as HTMLElement).style.width).toBe('25%')
  })

  it('a null seats-filled rate has no bar', async () => {
    await open({ ...SUMMARY, rows: [{ ...SUMMARY.rows[0]!, fillRate: null }] })
    const events = await screen.findByRole('table', { name: 'Events in this range' })
    expect(events.querySelector('.sum__bar')).toBeNull()
  })
})

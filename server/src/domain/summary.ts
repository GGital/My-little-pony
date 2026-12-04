import { z } from 'zod'
import type { EventPhase } from './attendance-rules.js'

/** Stub for the red run (S3-03): the real Feature-R rules arrive in the green commit. */
export type SummaryFacts = {
  id: number
  title: string
  startAt: Date
  endAt: Date
  status: 'PUBLISHED' | 'CANCELLED'
  capacity: number
  checkedIn: number
  registered: number
}
export type SummaryRow = { id: number; title: string; startAt: string; phase: EventPhase; fillRate: number | null; attendanceRate: number | null }
export type OrganizerSummary = {
  from: string
  to: string
  events: number
  cancelledEvents: number
  registrations: number
  checkIns: number
  averageFillRate: number | null
  attendanceRate: number | null
  rows: SummaryRow[]
}

export const summaryQuerySchema = z.object({}).passthrough()

export function summarise(range: { from: string; to: string }, _facts: SummaryFacts[], _at: Date): OrganizerSummary {
  return { ...range, events: 0, cancelledEvents: 0, registrations: 0, checkIns: 0, averageFillRate: null, attendanceRate: null, rows: [] }
}

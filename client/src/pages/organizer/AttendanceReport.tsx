import React, { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { ApiError } from '../../api/errors'
import type { EventSummary } from '../../api/types'
import { ErrorState } from '../../components/ErrorState'
import { Loading } from '../../components/Loading'
import { PageTop } from '../../components/PageTop'
import { NotFoundPage } from '../../routes/pages/NotFoundPage'
import './AttendanceReport.css'

/** E-20 (Sprint 3 contracts §0.2). Only this page reads it, so the type lives here (AGENTS.md §4). */
type AttendanceReportData = {
  event: EventSummary
  phase: 'UPCOMING' | 'IN_PROGRESS' | 'ENDED' | 'CANCELLED'
  capacity: number
  active: number
  checkedIn: number
  noShow: number | null
  cancelled: number
  eventCancelled: number
  fillRate: number | null
  attendanceRate: number | null
  cancelReason: string | null
}

/** "76%": the server sends unrounded rates; the page rounds half up to a whole percent, "—" for none (§0.1). */
const formatRate = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100 + 1e-9)}%`)

const AFTER_END = 'After the event ends'

/**
 * `/organizer/events/:id/attendance` (Sprint 3 contracts §2, Feature-Q): one event's attendance as a real table with a
 * caption and row headers (UX, NFR-10), not tiles. Before the end the no-show rows say so; on a cancelled event both
 * rates are "—" and the reason is shown. Another organizer's event and a malformed id show the not-found page (BR-14).
 */
export const AttendanceReport: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<AttendanceReportData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const load = useCallback(async () => {
    setData(null)
    setError(null)
    setNotFound(false)
    try {
      setData(await api.get<AttendanceReportData>(`/api/organizer/events/${id}/attendance`))
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setNotFound(true)
      else setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  if (notFound) return <NotFoundPage />

  if (error || !data) {
    return (
      <>
        <PageTop title="Attendance" />
        <div className="pbody">{error ? <ErrorState message={error} onRetry={load} /> : <Loading label="Loading the report…" />}</div>
      </>
    )
  }

  const { event, phase } = data
  const cancelled = phase === 'CANCELLED'
  // Before the end a number would be a guess (BR-20); on a cancelled event there is nothing to rate.
  const pending = phase === 'UPCOMING' || phase === 'IN_PROGRESS'
  const rows: [string, string | number][] = [
    ['Capacity', data.capacity],
    ['Registered', data.active],
    ['Cancelled by players', data.cancelled],
    ['Checked in', data.checkedIn],
    ['No-shows', data.noShow ?? (pending ? AFTER_END : '—')],
    ['Attendance rate', data.attendanceRate !== null ? formatRate(data.attendanceRate) : pending ? AFTER_END : '—'],
    ['Seats filled', formatRate(data.fillRate)],
  ]

  return (
    <>
      <PageTop
        title={event.title}
        subtitle="Event attendance"
        action={
          <div className="ptop__actions">
            <Link to={`/organizer/events/${event.id}/registrations`} className="btn-soft">
              Door check-in
            </Link>
            <Link to="/organizer" className="btn-soft">
              Dashboard
            </Link>
          </div>
        }
      />
      <div className="pbody">
        {cancelled && <p className="att__cancelled">Event cancelled: {data.cancelReason}</p>}
        <div className="table-scroll">
          <table className="data-table att__table">
            <caption>Attendance for {event.title}</caption>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="tabular-nums">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

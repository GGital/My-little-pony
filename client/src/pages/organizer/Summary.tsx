import React, { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { ApiError } from '../../api/errors'
import type { ApiErrorDetail } from '../../api/types'
import { ErrorState } from '../../components/ErrorState'
import { FormFieldError, fieldErrorProps } from '../../components/FormFieldError'
import { Loading } from '../../components/Loading'
import { PageTop } from '../../components/PageTop'
import { addDays, bangkokToday } from '../../utils/bangkokDay'
import { formatEventTime } from '../../utils/formatEventTime'
import { formatRate } from '../../utils/formatRate'
import './Summary.css'

/** E-21 (Sprint 3 contracts §0.2). Only this page reads it, so the types live here (AGENTS.md §4). */
type SummaryRow = {
  id: number
  title: string
  startAt: string
  phase: 'UPCOMING' | 'IN_PROGRESS' | 'ENDED'
  fillRate: number | null
  attendanceRate: number | null
}
type SummaryData = {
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

const DEFAULT_DAYS = 30

/**
 * `/organizer/summary` (Sprint 3 contracts §3, Feature-R): the organizer's own events over a range of Bangkok days, as a
 * summary table and a table with one row per event (NFR-10). The range is in the URL (`?from&to`), so a reload, a link and
 * the back button keep it; with none it is the last 30 days up to today. The server checks the range (D-30); a start
 * after the end is caught here first, since there is nothing to ask.
 */
export const Summary: React.FC = () => {
  const [params, setParams] = useSearchParams()
  const today = bangkokToday()
  const from = params.get('from') ?? addDays(today, 1 - DEFAULT_DAYS)
  const to = params.get('to') ?? today

  const [draft, setDraft] = useState({ from, to })
  const [data, setData] = useState<SummaryData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<ApiErrorDetail[]>([])
  // Showing the same dates again must ask again, so a submit bumps this.
  const [asked, setAsked] = useState(0)

  // The URL is the state: when it changes (the back button, a link), the inputs follow it.
  useEffect(() => setDraft({ from, to }), [from, to])

  const load = useCallback(async () => {
    setData(null)
    setError(null)
    setFieldErrors([])
    try {
      setData(await api.get<SummaryData>(`/api/organizer/summary?${new URLSearchParams({ from, to })}`))
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.details?.length) setFieldErrors(err.details)
      else setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [from, to])

  useEffect(() => {
    load()
  }, [load, asked])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const problems: ApiErrorDetail[] = []
    if (!draft.from) problems.push({ field: 'from', message: 'Choose a start date.' })
    if (!draft.to) problems.push({ field: 'to', message: 'Choose an end date.' })
    if (draft.from && draft.to && draft.from > draft.to) problems.push({ field: 'to', message: 'The end date must be on or after the start date.' })
    setFieldErrors(problems)
    if (problems.length) return
    setParams({ from: draft.from, to: draft.to })
    setAsked((n) => n + 1)
  }

  return (
    <>
      <PageTop title="Summary" subtitle="Your events over a range of days, in Bangkok time." />
      <div className="pbody">
        <form className="searchform sum__form" onSubmit={submit} noValidate>
          {/* The message sits beside the label, not inside it, so the input is still named just "From" or "To". */}
          <div className="searchform__field">
            <label htmlFor="sum-from" className="lbl">
              From
            </label>
            <input id="sum-from" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} {...fieldErrorProps('from', fieldErrors)} />
            <FormFieldError field="from" details={fieldErrors} />
          </div>
          <div className="searchform__field">
            <label htmlFor="sum-to" className="lbl">
              To
            </label>
            <input id="sum-to" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} {...fieldErrorProps('to', fieldErrors)} />
            <FormFieldError field="to" details={fieldErrors} />
          </div>
          <button type="submit" className="btn-big">
            Show summary
          </button>
        </form>

        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !data && !fieldErrors.length ? (
          <Loading label="Loading the summary…" />
        ) : data ? (
          <SummaryTables data={data} />
        ) : null}
      </div>
    </>
  )
}

const SummaryTables: React.FC<{ data: SummaryData }> = ({ data }) => {
  const figures: [string, string | number][] = [
    ['Events', data.events],
    ['Cancelled', data.cancelledEvents],
    ['Registrations', data.registrations],
    ['Check-ins', data.checkIns],
    ['Average seats filled', formatRate(data.averageFillRate)],
    ['Attendance rate', formatRate(data.attendanceRate)],
  ]
  return (
    <>
      <section className="sum__section">
        {/* Feature-Y: still one table with row headers, drawn as tiles (label above its value) by Summary.css. The roles
            are written out so a screen reader keeps the table whatever display the stylesheet gives its parts. */}
        <table className="sum__table sum__tiles" role="table">
          <caption>
            Summary from {data.from} to {data.to}
          </caption>
          <tbody role="rowgroup">
            {figures.map(([label, value]) => (
              <tr key={label} className="sum__tile" role="row">
                <th scope="row" role="rowheader">
                  {label}
                </th>
                <td className="sum__value tabular-nums" role="cell">
                  {value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="sum__section">
        {data.rows.length === 0 ? (
          <p className="sum__empty">No events start in this range.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table sum__table sum__events">
              <caption>Events in this range</caption>
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col">Starts</th>
                  <th scope="col">Seats filled</th>
                  <th scope="col">Attendance rate</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link to={`/organizer/events/${row.id}/attendance`}>{row.title}</Link>
                    </td>
                    <td>{formatEventTime(row.startAt)}</td>
                    <td className="tabular-nums">
                      <span className="sum__fill">
                        {formatRate(row.fillRate)}
                        {row.fillRate !== null && (
                          <span className="sum__bar" aria-hidden="true">
                            <span style={{ width: `${Math.min(100, Math.round(row.fillRate * 100))}%` }} />
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="tabular-nums">{formatRate(row.attendanceRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

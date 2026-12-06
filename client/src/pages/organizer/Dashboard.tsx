import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { ApiError } from '../../api/errors'
import type { EventDetail } from '../../api/types'
import { EmptyState } from '../../components/EmptyState'
import { ErrorState } from '../../components/ErrorState'
import { EventCard, SeatsChip } from '../../components/EventCard'
import { FormFieldError, fieldErrorProps } from '../../components/FormFieldError'
import { Icon } from '../../components/Icon'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { PageTop } from '../../components/PageTop'
import { bangkokToday } from '../../utils/bangkokDay'
import { label, seatsLeft } from '../../utils/eventDisplay'
import { GAME_LABELS, GAME_VALUES, gameLabel } from '../../utils/games'
import {
  NO_FILTERS,
  PRESETS,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  filterEvents,
  filtersToParams,
  phaseOf,
  presetRange,
  rangeProblem,
  readFilters,
  sortEvents,
  type Filters,
  type OrganizerEvent,
  type Phase,
} from './dashboardFilters'
import './Dashboard.css'

/** What a card's status chip says. An upcoming published event keeps the word "Published" the page always used. */
const PHASE_LABEL: Record<Phase, string> = {
  DRAFT: 'Draft',
  UPCOMING: 'Published',
  IN_PROGRESS: 'In progress',
  ENDED: 'Ended',
  CANCELLED: 'Cancelled',
}

/**
 * `/organizer` (contracts §8 Feature-E, Sprint 3 §8a Feature-Y): lists the signed-in organizer's own events and filters
 * them in the page: E-07 is not paged and already sends every event with its `phase`. The filters live in the URL.
 */
export const Dashboard: React.FC = () => {
  const [items, setItems] = useState<OrganizerEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Sprint 2 Feature-K (UX-15): Publish on a draft row, then a toast or the server's reason.
  const [publishing, setPublishing] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => readFilters(params), [params])
  const countRef = useRef<HTMLParagraphElement>(null)
  // A published row may leave a filtered list: focus then goes to the count, not to a button that is gone (Behaviour 6).
  const [focusCount, setFocusCount] = useState(0)

  const load = useCallback(async () => {
    setItems(null)
    setError(null)
    try {
      const data = await api.get<{ items: OrganizerEvent[] }>('/api/organizer/events')
      setItems(data.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (focusCount) countRef.current?.focus()
  }, [focusCount])

  const setFilters = (next: Filters) => setParams(filtersToParams(next), { replace: true })

  const publish = async (event: OrganizerEvent) => {
    if (publishing !== null) return
    setPublishing(event.id)
    setNotice(null)
    try {
      const published = await api.post<EventDetail>(`/api/organizer/events/${event.id}/publish`)
      // The server only publishes a start that has not passed, so a row published here is upcoming.
      setItems((list) => list && list.map((e) => (e.id === event.id ? { ...e, status: published.status, phase: 'UPCOMING' } : e)))
      setNotice({ tone: 'success', text: 'Your event is live.' })
      setFocusCount((n) => n + 1)
    } catch (err) {
      const text = err instanceof ApiError ? [err.message, ...(err.details ?? []).map((d) => d.message)].join(' ') : 'Something went wrong. Please try again.'
      setNotice({ tone: 'error', text })
    } finally {
      setPublishing(null)
    }
  }

  const create = (
    <Link to="/organizer/events/new" className="btn-big">
      <Icon name="plus" />
      Create event
    </Link>
  )

  const shown = items ? sortEvents(filterEvents(items, filters), filters.sort) : []

  return (
    <>
      <PageTop title="Dashboard" subtitle="Your events, with live seat counts. Filter them by status, game, date or text." action={
          <>
            <Link to="/organizer/store" className="btn-soft">
              Store profile
            </Link>
            {items?.length ? create : null}
          </>
        }
      />
      <div className="pbody">
        {notice && (
          <div className="page-alerts">
            <Notice tone={notice.tone} onClose={() => setNotice(null)}>
              {notice.text}
            </Notice>
          </div>
        )}
        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !items ? (
          <Loading label="Loading your events…" cards={3} />
        ) : items.length === 0 ? (
          <EmptyState
            title="Create your first event"
            description="Schedule a tournament, casual play or release event. Players can register as soon as it's published."
            action={{ label: '+ Create event', href: '/organizer/events/new' }}
          />
        ) : (
          <>
            <FilterForm filters={filters} onChange={setFilters} />
            <div className="dash__result">
              <p className="dash__count" data-testid="result-count" role="status" tabIndex={-1} ref={countRef}>
                Showing {shown.length} of {items.length} events
              </p>
              <ActiveFilters filters={filters} onChange={setFilters} />
            </div>
            {shown.length === 0 ? (
              <EmptyState
                title="No events match these filters"
                description="Try a different status, game or date range, or clear the filters to see all of your events."
                icon="search"
                action={{ label: 'Clear filters', onClick: () => setFilters({ ...NO_FILTERS, sort: filters.sort }) }}
              />
            ) : (
              <div className="stack">
                {shown.map((event) => (
                  <DashboardCard key={event.id} event={event} publishing={publishing} onPublish={publish} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}

const FilterForm: React.FC<{ filters: Filters; onChange: (next: Filters) => void }> = ({ filters, onChange }) => {
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value })
  const today = bangkokToday()
  const problem = rangeProblem(filters)
  const toDetails = problem ? [{ field: 'to', message: problem }] : []
  return (
    <form className="searchform dash__filters" role="search" aria-label="Filter your events" onSubmit={(e) => e.preventDefault()}>
      <div className="searchform__field searchform__field--wide">
        <label htmlFor="dash-q" className="lbl">
          Search
        </label>
        <input id="dash-q" type="search" value={filters.q} maxLength={100} placeholder="Title, venue or city" onChange={(e) => set('q', e.target.value)} />
      </div>
      <div className="searchform__field">
        <label htmlFor="dash-status" className="lbl">
          Status
        </label>
        <select id="dash-status" value={filters.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="searchform__field">
        <label htmlFor="dash-game" className="lbl">
          Game
        </label>
        <select id="dash-game" value={filters.game} onChange={(e) => set('game', e.target.value)}>
          <option value="">All games</option>
          {GAME_VALUES.map((g) => (
            <option key={g} value={g}>
              {GAME_LABELS[g]}
            </option>
          ))}
        </select>
      </div>
      <div className="searchform__field">
        <label htmlFor="dash-type" className="lbl">
          Event type
        </label>
        <select id="dash-type" value={filters.type} onChange={(e) => set('type', e.target.value)}>
          <option value="">All types</option>
          {TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="searchform__field">
        <label htmlFor="dash-from" className="lbl">
          From
        </label>
        <input id="dash-from" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
      </div>
      <div className="searchform__field">
        <label htmlFor="dash-to" className="lbl">
          To
        </label>
        <input id="dash-to" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} {...fieldErrorProps('to', toDetails)} />
        <FormFieldError field="to" details={toDetails} />
      </div>
      <div className="dash__row">
        <div className="dash__presets" role="group" aria-label="Date presets">
          {PRESETS.map((p) => {
            const range = presetRange(p.id, today)
            const pressed = filters.from === range.from && filters.to === range.to
            return (
              <button key={p.id} type="button" className="dash__preset" aria-pressed={pressed} onClick={() => onChange({ ...filters, ...range })}>
                {p.label}
              </button>
            )
          })}
        </div>
        <div className="searchform__field dash__sort">
          <label htmlFor="dash-sort" className="lbl">
            Sort by
          </label>
          <select id="dash-sort" value={filters.sort} onChange={(e) => set('sort', e.target.value as Filters['sort'])}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </form>
  )
}

/** The filters in force as chips with a remove button, and Clear all. The sort is not a filter, so it never shows here. */
const ActiveFilters: React.FC<{ filters: Filters; onChange: (next: Filters) => void }> = ({ filters, onChange }) => {
  const chips: { key: 'q' | 'status' | 'game' | 'type' | 'from' | 'to'; text: string }[] = []
  if (filters.q.trim()) chips.push({ key: 'q', text: `Matching: ${filters.q.trim()}` })
  if (filters.status) chips.push({ key: 'status', text: `Status: ${STATUS_OPTIONS.find((o) => o.value === filters.status)?.label}` })
  if (filters.game) chips.push({ key: 'game', text: `Game: ${gameLabel(filters.game)}` })
  if (filters.type) chips.push({ key: 'type', text: `Type: ${label(filters.type)}` })
  if (filters.from) chips.push({ key: 'from', text: `From: ${filters.from}` })
  if (filters.to) chips.push({ key: 'to', text: `To: ${filters.to}` })
  if (chips.length === 0) return null
  return (
    <div className="chips filterchips" role="group" aria-label="Active filters">
      {chips.map(({ key, text }) => (
        <span key={key} className="chip chip--filter">
          <span>{text}</span>
          <button type="button" aria-label={`Remove filter ${text}`} onClick={() => onChange({ ...filters, [key]: '' })}>
            ×
          </button>
        </span>
      ))}
      <button type="button" className="linkbtn" onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}>
        Clear all
      </button>
    </div>
  )
}

const DashboardCard: React.FC<{ event: OrganizerEvent; publishing: number | null; onPublish: (event: OrganizerEvent) => void }> = ({ event, publishing, onPublish }) => {
  const phase = phaseOf(event)
  return (
    <EventCard
      event={event}
      aside={
        <>
          <div className="chips">
            <span className={`chip ${event.status === 'CANCELLED' ? 'chip--cancelled' : 'chip--muted'}`}>{PHASE_LABEL[phase]}</span>
            {event.status !== 'CANCELLED' && <SeatsChip event={event} />}
          </div>
          {event.status !== 'CANCELLED' && <span className="event-card__note tabular-nums">{seatsLeft(event.seatsRemaining)}</span>}
          <div className="event-card__actions">
            {event.status === 'DRAFT' ? (
              <button
                type="button"
                className="btn-soft btn-soft--primary"
                onClick={() => onPublish(event)}
                disabled={publishing !== null}
                aria-busy={publishing === event.id}
                aria-label={`Publish ${event.title}`}
              >
                {publishing === event.id ? 'Publishing…' : 'Publish'}
              </button>
            ) : (
              <Link to={`/organizer/events/${event.id}/registrations`} className="btn-soft btn-soft--primary" aria-label={`Registrations for ${event.title}`}>
                Registrations
              </Link>
            )}
            {event.status !== 'DRAFT' && (
              <Link to={`/organizer/events/${event.id}/attendance`} className="btn-soft" aria-label={`Attendance for ${event.title}`}>
                Attendance
              </Link>
            )}
            {event.status !== 'DRAFT' && event.type === 'TOURNAMENT' && (
              <Link to={`/organizer/events/${event.id}/tournament`} className="btn-soft" aria-label={`Tournament for ${event.title}`}>
                Tournament
              </Link>
            )}
            {event.status !== 'CANCELLED' && (
              <Link to={`/organizer/events/${event.id}/edit`} className="btn-soft" aria-label={`Edit ${event.title}`}>
                Edit
              </Link>
            )}
            <Link to={`/events/${event.id}`} className="btn-soft" aria-label={`View ${event.title}`}>
              View
            </Link>
          </div>
        </>
      }
    />
  )
}

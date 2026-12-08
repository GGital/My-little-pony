import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { ApiError } from '../api/errors'
import type { EventDetail as EventDetailType, ParticipantRegistration } from '../api/types'
import { ActionButton } from '../components/ActionButton'
import { CancelRegistrationDialog } from '../components/CancelRegistrationDialog'
import { CancelEventDialog } from '../components/CancelEventDialog'
import { ErrorState } from '../components/ErrorState'
import { Loading } from '../components/Loading'
import { SeatCard } from '../components/SeatCard'
import { EventBanner } from '../components/EventBanner'
import { GameChip } from '../components/GameChip'
import { StoreLogo } from '../components/StoreLogo'
import { StoreHost } from '../components/StoreHost'
import { NotFoundPage } from '../routes/pages/NotFoundPage'
import { Icon, type IconName } from '../components/Icon'
import { Notice } from '../components/Notice'
import { formatDate, formatTimeRange, label } from '../utils/eventDisplay'
import './EventDetail.css'

/** UX-10: "Thu 5 Nov · 15:00" in Bangkok time (Feature-M). */
const closesAt = (iso: string) => {
  const p = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', ...o }).format(new Date(iso))
  return `${p({ weekday: 'short' })} ${p({ day: 'numeric' })} ${p({ month: 'short' })} · ${p({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
}

/** The server's message plus each field detail, e.g. "Those event times don't work. The start must be …". */
const reason = (err: unknown) =>
  err instanceof ApiError
    ? [err.message, ...(err.details ?? []).map((d) => d.message)].join(' ')
    : 'Something went wrong. Please try again.'

export const EventDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const [toastMessage, setToastMessage] = useState<string | null>(() => (location.state as { toast?: string } | null)?.toast ?? null)

  useEffect(() => {
    if ((location.state as { toast?: string } | null)?.toast) {
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [navigate, location.pathname, location.state])
  const [event, setEvent] = useState<EventDetailType | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState<boolean>(false)
  const [registering, setRegistering] = useState(false)
  const [secured, setSecured] = useState(false)
  const [alert, setAlert] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [publishing, setPublishing] = useState(false)
  // SR-05 (AC-SR5-04): after the owner confirms Cancel event, the notice takes focus (the button that opened the dialog is gone).
  const [focusCancelNotice, setFocusCancelNotice] = useState(false)
  const cancelNoticeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusCancelNotice) cancelNoticeRef.current?.focus()
  }, [focusCancelNotice])
  const [showCancel, setShowCancel] = useState(false)
  const [showCancelSeat, setShowCancelSeat] = useState(false)

  /** `silent` refreshes the counts after a 409 without replacing the page by the loading state. */
  const fetchDetail = useCallback(async (silent = false) => {
    if (!id || !/^[1-9]\d*$/.test(id)) {
      setNotFound(true)
      setLoading(false)
      return
    }

    if (!silent) setLoading(true)
    setError(null)
    setNotFound(false)

    try {
      const data = await api.get<EventDetailType>(`/api/events/${id}`, { auth: 'optional' })
      setEvent(data)
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
        setNotFound(true)
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load event details.')
      }
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchDetail()
  }, [fetchDetail])

  // Contracts §10 Behaviour 1–4: E-09, then the "seat secured" moment on 201, or the server's reason on 409.
  const onRegister = async () => {
    if (!event || registering) return
    setRegistering(true)
    setAlert(null)
    try {
      const registration = await api.post<ParticipantRegistration>(`/api/events/${event.id}/registrations`)
      const { registeredCount, seatsRemaining } = registration.event
      setEvent({ ...event, registeredCount, seatsRemaining, viewer: { action: 'REGISTERED', registrationId: registration.id, canCancel: registration.canCancel } })
      setSecured(true)
      setAnnouncement(
        `You're registered for ${event.title}. ${seatsRemaining} seat${seatsRemaining === 1 ? '' : 's'} left.`
      )
    } catch (err) {
      setAlert(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
      await fetchDetail(true)
    } finally {
      setRegistering(false)
    }
  }

  // Sprint 2 Feature-K: E-14 publishes the owner's draft; the page then shows the published event.
  const onPublish = async () => {
    if (!event || publishing) return
    setPublishing(true)
    setAlert(null)
    try {
      setEvent(await api.post<EventDetailType>(`/api/organizer/events/${event.id}/publish`))
      setToastMessage('Your event is live.')
    } catch (err) {
      setAlert(reason(err))
    } finally {
      setPublishing(false)
    }
  }

  if (loading) {
    return <Loading label="Loading event…" />
  }

  if (notFound) {
    return <NotFoundPage />
  }

  if (error || !event) {
    return <ErrorState message={error ?? 'Event not found.'} onRetry={fetchDetail} />
  }

  const info = (icon: IconName, content: React.ReactNode) => (
    <div className="info-row">
      <div className="ico">
        <Icon name={icon} />
      </div>
      <div>{content}</div>
    </div>
  )

  // Only the owner ever receives a draft (E-05 answers 404 to everyone else).
  const isOwnDraft = event.status === 'DRAFT' && event.viewer.action === 'MANAGE'
  const isCancelled = event.status === 'CANCELLED'
  const storeName = event.store?.displayName ?? event.organizer.displayName
  // Only a published event that has not started can be cancelled (E-15); the server checks again.
  const canCancel = event.viewer.action === 'MANAGE' && event.status === 'PUBLISHED' && !event.hasStarted

  return (
    <>
      {showCancel && (
        <CancelEventDialog
          eventId={event.id}
          registeredCount={event.registeredCount}
          onClose={() => setShowCancel(false)}
          onCancelled={(cancelled) => {
            setEvent(cancelled)
            setShowCancel(false)
            setAlert(null)
            setFocusCancelNotice(true)
          }}
        />
      )}
      {showCancelSeat && event.viewer.registrationId !== null && (
        <CancelRegistrationDialog
          registrationId={event.viewer.registrationId}
          eventTitle={event.title}
          onClose={() => setShowCancelSeat(false)}
          onCancelled={(done) => {
            // The seat is free at once: counts come from the response, and the button goes back to REGISTER.
            const { registeredCount, seatsRemaining } = done.event
            setEvent({ ...event, registeredCount, seatsRemaining, viewer: { action: 'REGISTER', registrationId: null, canCancel: false } })
            setShowCancelSeat(false)
            setSecured(false)
            setAlert(null)
            setToastMessage('Your registration is cancelled.')
            fetchDetail(true)
          }}
          onFailed={(message) => {
            setShowCancelSeat(false)
            setAlert(message)
            fetchDetail(true)
          }}
        />
      )}
      {isCancelled && (
        <div className="page-alerts">
          <Notice tone="error" role="status" boxRef={cancelNoticeRef}>
            Cancelled by the organizer: {event.cancelReason}
          </Notice>
        </div>
      )}
      {isOwnDraft && (
        <div className="page-alerts">
          <Notice tone="warning" role="status">
            Draft — only you can see this event.
          </Notice>
        </div>
      )}
      <div aria-live="polite" className="visually-hidden-live">
        {announcement}
      </div>
      {(toastMessage || alert) && (
        <div className="page-alerts">
          {toastMessage && (
            <Notice tone="success" onClose={() => setToastMessage(null)}>
              {toastMessage}
            </Notice>
          )}
          {alert && <Notice tone="error">{alert}</Notice>}
        </div>
      )}

      {/* The event page of the Store Branding prototype (design-direction §5.2, §5.4): the banner, the logo over its corner, the
          title below them, and one action card (seats, the button and its note) dealt over the banner's edge. */}
      <article className="evd">
        <EventBanner url={event.bannerUrl ?? null} />
        <div className="evd__head">
          <div className="evd__title">
            <StoreLogo name={storeName} url={event.store?.logoUrl ?? null} size="lg" overlap />
            <h1>{event.title}</h1>
            <p className="host">
              at <strong>{event.venueName}</strong> · {event.city}
            </p>
            <div className="evd__chips">
              <span className="pill">{label(event.type)}</span>
              {event.game && <GameChip game={event.game} />}
              <span className="pill pill--muted">{label(event.format)}</span>
            </div>
            <dl className="evd__facts">
              <div>
                <dt className="lbl">Date</dt>
                <dd>{formatDate(event.startAt)}</dd>
              </div>
              <div>
                <dt className="lbl">Time</dt>
                <dd className="tabular-nums">{formatTimeRange(event.startAt, event.endAt)}</dd>
              </div>
              {isCancelled ? (
                <div>
                  <dt className="lbl">Status</dt>
                  <dd>Cancelled</dd>
                </div>
              ) : (
                event.registrationDeadline && (
                  <div>
                    <dt className="lbl">Registration closes</dt>
                    <dd className="tabular-nums">{closesAt(event.registrationDeadline)}</dd>
                  </div>
                )
              )}
            </dl>
          </div>

          {/* One card: the seats and the button that takes one. The "You're in." flip happens here, in the first screen. */}
          <aside className="evd__action" role="complementary" aria-label="Registration">
            <SeatCard event={event} secured={secured} />
            <div className="evd__cta">
              {isOwnDraft ? (
                <button type="button" className="btn-big" onClick={onPublish} disabled={publishing} aria-busy={publishing}>
                  {publishing ? 'Publishing…' : 'PUBLISH EVENT'}
                </button>
              ) : isCancelled ? (
                <button type="button" className="btn-big" disabled>
                  REGISTRATION CLOSED
                </button>
              ) : (
                <ActionButton
                  action={event.viewer.action}
                  eventId={event.id}
                  registrationId={event.viewer.registrationId}
                  capacity={event.capacity}
                  registeredCount={event.registeredCount}
                  onRegister={onRegister}
                  busy={registering}
                />
              )}
              {!isCancelled && event.viewer.action === 'REGISTERED' && event.type === 'TOURNAMENT' && event.viewer.registrationId !== null && (
                <Link to={`/me/registrations/${event.viewer.registrationId}/tournament`} className="btn-soft">
                  My tournament
                </Link>
              )}
              {!isCancelled && event.viewer.action === 'REGISTERED' && event.viewer.canCancel && (
                <button type="button" className="btn-soft btn-soft--danger" onClick={() => setShowCancelSeat(true)}>
                  Cancel registration
                </button>
              )}
            </div>
          </aside>
        </div>

        <div className="evd__body">
          <section className="box details-box">
            <h2>Event details</h2>
            {info(
              'cal',
              <>
                {formatDate(event.startAt)}
                <br />
                <span className="tabular-nums">{formatTimeRange(event.startAt, event.endAt)}</span> (Bangkok time)
              </>
            )}
            {info('pin', event.venueAddress)}
            {info(
              'trophy',
              <>
                {label(event.format)}
                {event.structureNote && (
                  <>
                    <br />
                    {event.structureNote}
                  </>
                )}
              </>
            )}
            {info('fee', event.feeLabel || 'Free')}
            {/* Plain text only: the description is never parsed as HTML (AC-C-06, NFR-15). */}
            {event.description && <p className="description">{event.description}</p>}
          </section>

          <div className="evd__side">
            <StoreHost event={event} />
            {event.viewer.action === 'MANAGE' && !isOwnDraft && (
              <section className="box manage-box">
                <h2>Your event</h2>
                <p className="sub mb-3">You can see who registered. Players only see the seat count.</p>
                <Link to={`/organizer/events/${event.id}/registrations`} className="btn-soft">
                  View registrations
                  <Icon name="arrow" size="sm" />
                </Link>
                {canCancel && (
                  <button type="button" className="btn-soft btn-soft--danger mt-3" onClick={() => setShowCancel(true)}>
                    Cancel event
                  </button>
                )}
              </section>
            )}
          </div>
        </div>
      </article>
    </>
  )
}

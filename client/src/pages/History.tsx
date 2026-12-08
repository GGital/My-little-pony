import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import type { EventSummary } from '../api/types'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { EventCard } from '../components/EventCard'
import { Icon } from '../components/Icon'
import { Loading } from '../components/Loading'
import { EVENT_TABS, PageTop } from '../components/PageTop'
import { Pagination } from '../components/Pagination'
import { ordinal } from '../utils/ordinal'
import './History.css'

type FinalStatus = 'ATTENDED' | 'NO_SHOW' | 'CANCELLED' | 'EVENT_CANCELLED'
interface HistoryItem {
  registrationId: number
  finalStatus: FinalStatus
  event: EventSummary
  cancelReason: string | null
  /** Feature-X: the placing in a finished tournament the player was in (contracts §8, E-22). */
  placing?: { rank: number; of: number } | null
}
interface HistoryPage {
  items: HistoryItem[]
  meta: { page: number; pageSize: number; totalItems: number }
}

/** The status chip: words as well as colour (UX-24). */
const StatusChip: React.FC<{ item: HistoryItem }> = ({ item }) => {
  switch (item.finalStatus) {
    case 'ATTENDED':
      return (
        <span className="chip chip--attended">
          <Icon name="check" size="sm" />
          Attended
        </span>
      )
    case 'NO_SHOW':
      return <span className="chip chip--low">No-show</span>
    case 'CANCELLED':
      return <span className="chip chip--muted">Cancelled</span>
    case 'EVENT_CANCELLED':
      return (
        <>
          <span className="chip chip--cancelled">
            <Icon name="alert" size="sm" />
            Event cancelled
          </span>
          {item.cancelReason && <span className="event-card__note history__reason">{item.cancelReason}</span>}
        </>
      )
  }
}

/** `/me/history` (Sprint 3 contracts §4): the participant's past events with a final status, newest first, 20 a page. */
export const History: React.FC = () => {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<HistoryPage | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (p: number) => {
    setData(null)
    setError(null)
    try {
      setData(await api.get<HistoryPage>(`/api/me/history?page=${p}`))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [])

  useEffect(() => {
    load(page)
  }, [load, page])

  return (
    <>
      <PageTop title="History" tabs={EVENT_TABS} />
      <div className="pbody">
        {error ? (
          <ErrorState message={error} onRetry={() => load(page)} />
        ) : !data ? (
          <Loading label="Loading your history…" cards={2} />
        ) : data.meta.totalItems === 0 ? (
          <EmptyState
            title="No past events yet"
            description="Events you attended, missed or cancelled show up here once they are over."
            action={{ label: 'Find an Event', href: '/events' }}
          />
        ) : (
          <>
            <div className="listhead">
              <h2>Past events</h2>
              <span className="lbl">Newest first</span>
            </div>
            <ul className="stack history__list">
              {data.items.map((item) => (
                <li key={item.registrationId}>
                  <EventCard event={item.event} to={`/events/${item.event.id}`} aside={
                      <>
                        <StatusChip item={item} />
                        {item.placing && (
                          <span className="chip chip--muted tabular-nums">
                            {ordinal(item.placing.rank)} of {item.placing.of}
                          </span>
                        )}
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
            <Pagination page={data.meta.page} totalItems={data.meta.totalItems} onPage={setPage} />
          </>
        )}
      </div>
    </>
  )
}

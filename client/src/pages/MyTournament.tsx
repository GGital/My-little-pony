import React, { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api/client'
import { ApiError } from '../api/errors'
import { ErrorState } from '../components/ErrorState'
import { Loading } from '../components/Loading'
import { PageTop } from '../components/PageTop'
import { ordinal } from '../utils/ordinal'

/** E-32 (Sprint 3 contracts §8 Behaviour 4, D-32). Only this page reads it, so the type lives here (AGENTS.md §4). */
type MyTournamentView = {
  status: 'RUNNING' | 'FINISHED'
  round: number
  table: number
  opponent: { displayName: string } | null
  record: { wins: number; losses: number; draws: number }
  points: number
  rank: number
  of: number
  finalPlacing: { rank: number; of: number } | null
}

/**
 * `/me/registrations/:id/tournament`: the player's own table, opponent, record and placing, and nothing of anybody else. A
 * registration with no entry (the tournament has not started, or it is not theirs) says there is no table yet.
 */
export const MyTournament: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<MyTournamentView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [noTable, setNoTable] = useState(false)

  const load = useCallback(async () => {
    setData(null)
    setError(null)
    setNoTable(false)
    try {
      setData(await api.get<MyTournamentView>(`/api/me/registrations/${id}/tournament`))
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setNoTable(true)
      else setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  if (noTable) {
    return (
      <>
        <PageTop title="My tournament" />
        <div className="pbody">
          <p>You don't have a table yet. Check back once the tournament has started.</p>
        </div>
      </>
    )
  }
  if (error || !data) {
    return (
      <>
        <PageTop title="My tournament" />
        <div className="pbody">{error ? <ErrorState message={error} onRetry={load} /> : <Loading label="Loading your tournament…" />}</div>
      </>
    )
  }

  const { record } = data
  return (
    <>
      <PageTop title="My tournament" />
      <div className="pbody">
        {data.finalPlacing ? (
          <h2>
            Final placing: {ordinal(data.finalPlacing.rank)} of {data.finalPlacing.of}
          </h2>
        ) : (
          <h2>
            Round {data.round} · Table {data.table} · {data.opponent ? <>You play <strong>{data.opponent.displayName}</strong></> : 'You have a bye'}
          </h2>
        )}
        <dl className="tabular-nums">
          <dt className="lbl">Your record</dt>
          <dd>
            {record.wins}–{record.losses}–{record.draws} · {data.points} points
          </dd>
          {!data.finalPlacing && (
            <>
              <dt className="lbl">Your rank</dt>
              <dd>
                {ordinal(data.rank)} of {data.of}
              </dd>
            </>
          )}
        </dl>
      </div>
    </>
  )
}

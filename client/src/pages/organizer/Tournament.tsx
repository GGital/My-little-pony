import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { ApiError } from '../../api/errors'
import type { ApiErrorDetail, EventSummary } from '../../api/types'
import { ErrorState } from '../../components/ErrorState'
import { FormFieldError, fieldErrorProps } from '../../components/FormFieldError'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { PageTop } from '../../components/PageTop'
import { NotFoundPage } from '../../routes/pages/NotFoundPage'
import './Tournament.css'

/** E-31 / E-26 / E-27 / E-29 (Sprint 3 contracts §7) and E-28 / E-30 (§8). Only this page reads them, so the types live here (AGENTS.md §4). */
type Player = { entryId: number; displayName: string }
type Match = {
  id: number
  table: number
  a: Player
  b: Player | null
  result: { aWins: number; bWins: number; draws: number } | null
}
type Standing = {
  rank: number
  entryId: number
  displayName: string
  points: number
  wins: number
  losses: number
  draws: number
  dropped: boolean
  /** Tiebreakers as percentages, four decimals (BR-24); the table shows one. */
  omw: number
  gw: number
  ogw: number
}
type TournamentView = {
  event: EventSummary
  status: 'NOT_STARTED' | 'RUNNING' | 'FINISHED'
  rounds: number | null
  maxRounds: number | null
  defaultRounds: number | null
  currentRound: number | null
  roundComplete: boolean | null
  candidates: { registrationId: number; displayName: string }[]
  matches: Match[]
  standings: Standing[]
  winner: Player | null
}

/**
 * The box a wide table scrolls in on a phone. A box that scrolls must be reachable from the keyboard, so it is a focusable
 * region named like its table (axe: scrollable-region-focusable).
 */
const ScrollBox: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
  <div className="table-scroll" tabIndex={0} role="region" aria-label={name}>
    {children}
  </div>
)

/** "2–0", "2–1", "1–1–1": the games won by each side, and the drawn games when there were any. */
const resultText = (r: Match['result']) => (r === null ? 'No result yet' : `${r.aWins}–${r.bWins}${r.draws > 0 ? `–${r.draws}` : ''}`)

/** What the live region says after a round is paired: "Round 2 paired: 8 tables, 1 bye". */
const pairedText = (round: number, matches: Match[]) => {
  const byes = matches.filter((m) => m.b === null).length
  return `Round ${round} paired: ${matches.length} tables${byes > 0 ? `, ${byes} bye` : ''}`
}

/** "55.6%": one decimal, as the contract shows the tiebreakers (compared unrounded on the server). */
const pct = (v: number) => `${v.toFixed(1)}%`

/** The quick buttons of §8 Behaviour 1: games won by A, by B, and drawn. */
const QUICK: [number, number, number][] = [[2, 0, 0], [2, 1, 0], [1, 2, 0], [0, 2, 0], [1, 1, 0]]

type Counts = { aWins: number; bWins: number; draws: number }

/**
 * The result control of one table (FR-34): three steppers and the quick buttons. A quick button saves at once; "Save result"
 * saves what the steppers show. The steppers start from the saved result and follow it when the view changes.
 */
const ResultControl: React.FC<{
  match: Match & { b: Player }
  busy: string | null
  errors: ApiErrorDetail[]
  onSave: (match: Match, counts: Counts, button: string) => void
}> = ({ match, busy, errors, onSave }) => {
  const saved = match.result ?? { aWins: 0, bWins: 0, draws: 0 }
  const [draft, setDraft] = useState<Record<keyof Counts, string>>({ aWins: String(saved.aWins), bWins: String(saved.bWins), draws: String(saved.draws) })
  useEffect(() => setDraft({ aWins: String(saved.aWins), bWins: String(saved.bWins), draws: String(saved.draws) }), [saved.aWins, saved.bWins, saved.draws])
  const key = `result:${match.id}`
  const field = (name: keyof Counts, label: string) => (
    <div className="trn__stepper">
      <label htmlFor={`${key}:${name}`} className="lbl">
        {label}
      </label>
      <input
        id={`${key}:${name}`}
        type="number"
        min={0}
        max={3}
        value={draft[name]}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
        {...fieldErrorProps(name, errors)}
      />
    </div>
  )
  const saving = busy === key
  return (
    <fieldset className="trn__result">
      <legend>
        Result for table {match.table}: {match.a.displayName} v {match.b.displayName}
      </legend>
      <div className="trn__steppers">
        {field('aWins', `Games won by ${match.a.displayName}`)}
        {field('bWins', `Games won by ${match.b.displayName}`)}
        {field('draws', 'Drawn games')}
      </div>
      <div className="trn__quick">
        {QUICK.map(([a, b, d]) => {
          const label = `${a}–${b}`
          return (
            <button
              key={label}
              type="button"
              className="btn-soft"
              disabled={busy !== null && busy !== `${key}:${label}`}
              aria-busy={busy === `${key}:${label}`}
              onClick={() => onSave(match, { aWins: a, bWins: b, draws: d }, `${key}:${label}`)}
            >
              {label}
            </button>
          )
        })}
        <button
          type="button"
          className="btn-soft btn-soft--primary"
          disabled={busy !== null && !saving}
          aria-busy={saving}
          onClick={() => onSave(match, { aWins: Number(draft.aWins), bWins: Number(draft.bWins), draws: Number(draft.draws) }, key)}
        >
          Save result
        </button>
      </div>
      {['aWins', 'bWins', 'draws'].map((name) => (
        <FormFieldError key={name} field={name} details={errors} />
      ))}
    </fieldset>
  )
}

/** One round as a real table with a caption, the table number first (UX-22). `withResult` is off for the wall print. */
const PairingsTable: React.FC<{ round: number; matches: Match[]; withResult: boolean }> = ({ round, matches, withResult }) => (
  <ScrollBox name={`Round ${round} pairings`}>
    <table className="data-table trn__pairings">
      <caption>Round {round} pairings</caption>
      <thead>
        <tr>
          <th scope="col">Table</th>
          <th scope="col">Player A</th>
          <th scope="col">Player B</th>
          {withResult && <th scope="col">Result</th>}
        </tr>
      </thead>
      <tbody>
        {matches.map((m) => (
          <tr key={m.id}>
            <th scope="row" className="trn__table tabular-nums">
              {m.table}
            </th>
            <td>{m.a.displayName}</td>
            <td>{m.b ? m.b.displayName : <span className="trn__bye">Bye</span>}</td>
            {withResult && <td className="tabular-nums">{resultText(m.result)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  </ScrollBox>
)

/**
 * `/organizer/events/:id/tournament` (Sprint 3 contracts §7, Feature-W): the owner starts a tournament from the checked-in
 * players, reads each round as a table, pairs the next round, and drops a player. A missing or foreign event, or one that
 * is not a tournament, shows the not-found page (BR-14). START and PAIR show a busy state and ignore a second press.
 */
export const Tournament: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [params] = useSearchParams()
  const [data, setData] = useState<TournamentView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [rounds, setRounds] = useState('')
  const [fieldErrors, setFieldErrors] = useState<ApiErrorDetail[]>([])
  const [actionError, setActionError] = useState<string | null>(null)
  const [resultErrors, setResultErrors] = useState<{ matchId: number; details: ApiErrorDetail[] } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const pressed = useRef(false) // a second press while one is under way is ignored (the server lock makes it safe anyway)

  const show = useCallback((view: TournamentView) => {
    setData(view)
    setRounds(String(view.defaultRounds ?? ''))
  }, [])

  const load = useCallback(async (current: () => boolean = () => true) => {
    setData(null)
    setError(null)
    setNotFound(false)
    try {
      const view = await api.get<TournamentView>(`/api/organizer/events/${id}/tournament`)
      if (current()) show(view) // a stale load (StrictMode's first run) must not reset what was typed
    } catch (err) {
      if (!current()) return
      if (err instanceof ApiError && (err.status === 404 || err.status === 400 || err.code === 'NOT_A_TOURNAMENT')) setNotFound(true)
      else setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }, [id, show])

  useEffect(() => {
    let current = true
    load(() => current)
    return () => {
      current = false
    }
  }, [load])

  /** Runs one write: busy while it is under way, the new view on success, its message on failure. */
  const act = async (
    name: string,
    run: () => Promise<TournamentView>,
    announce: (view: TournamentView) => string,
    onInvalid?: (details: ApiErrorDetail[]) => void,
  ) => {
    if (pressed.current) return
    pressed.current = true
    setBusy(name)
    setActionError(null)
    setFieldErrors([])
    setResultErrors(null)
    try {
      const view = await run()
      setData(view)
      setAnnouncement(announce(view))
    } catch (err) {
      if (err instanceof ApiError && err.status === 422 && err.details?.length) setFieldErrors(err.details)
      else if (err instanceof ApiError && err.status === 400 && err.details?.length && onInvalid) onInvalid(err.details)
      else setActionError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      pressed.current = false
      setBusy(null)
    }
  }

  if (notFound) return <NotFoundPage />
  if (error || !data) {
    return (
      <>
        <PageTop title="Tournament" />
        <div className="pbody">{error ? <ErrorState message={error} onRetry={() => load()} /> : <Loading label="Loading the tournament…" />}</div>
      </>
    )
  }

  const { event, status, currentRound } = data
  const printing = params.get('view') === 'print' && status !== 'NOT_STARTED' && currentRound !== null

  if (printing) {
    return (
      <div className="pbody trn__print">
        <div className="trn__noprint trn__printbar">
          <Link to={`/organizer/events/${event.id}/tournament`} className="btn-soft">
            Back to the tournament
          </Link>
          <button type="button" className="btn-soft btn-soft--primary" onClick={() => window.print()}>
            Print
          </button>
        </div>
        <h1>{event.title}</h1>
        <ScrollBox name={`Round ${currentRound} pairings`}>
          <table className="data-table trn__pairings trn__pairings--wall">
            <caption>Round {currentRound} pairings</caption>
            <thead>
              <tr>
                <th scope="col">Table</th>
                <th scope="col">Player A</th>
                <th scope="col">Player B</th>
              </tr>
            </thead>
            <tbody>
              {data.matches.map((m) => (
                <tr key={m.id}>
                  <th scope="row" className="trn__table tabular-nums">
                    {m.table}
                  </th>
                  <td>{m.a.displayName}</td>
                  <td>{m.b ? m.b.displayName : <span className="trn__bye">Bye</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      </div>
    )
  }

  const start = () =>
    act(
      'start',
      () => {
        const asked = Number.parseInt(rounds, 10)
        return api.post<TournamentView>(`/api/organizer/events/${event.id}/tournament/start`, Number.isNaN(asked) ? {} : { rounds: asked })
      },
      (view) => pairedText(1, view.matches),
    )
  const pair = () =>
    act(
      'pair',
      () => api.post<TournamentView>(`/api/organizer/events/${event.id}/tournament/rounds`, {}),
      (view) => pairedText(view.currentRound ?? 0, view.matches),
    )
  const drop = (standing: Standing) =>
    act(
      `drop:${standing.entryId}`,
      () => api.post<TournamentView>(`/api/organizer/tournament-entries/${standing.entryId}/drop`, {}),
      () => `${standing.displayName} dropped`,
    )

  const save = (match: Match, counts: Counts, button: string) =>
    act(
      button,
      () => api.put<TournamentView>(`/api/organizer/matches/${match.id}/result`, counts),
      () => `Table ${match.table} result saved: ${match.a.displayName} ${counts.aWins}–${counts.bWins}${counts.draws > 0 ? `–${counts.draws}` : ''} ${match.b!.displayName}`,
      (details) => setResultErrors({ matchId: match.id, details }),
    )
  const finish = () =>
    act(
      'finish',
      () => api.post<TournamentView>(`/api/organizer/events/${event.id}/tournament/finish`, {}),
      (view) => `Tournament finished. Winner: ${view.winner?.displayName ?? ''}`,
    )

  const enoughPlayers = data.maxRounds !== null
  const lastRound = data.rounds !== null && currentRound !== null && currentRound >= data.rounds

  return (
    <>
      <PageTop
        title={event.title}
        subtitle="Tournament"
        action={
          <div className="ptop__actions">
            {status !== 'NOT_STARTED' && (
              <Link to="?view=print" className="btn-soft">
                Print pairings
              </Link>
            )}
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
        <div role="status" aria-live="polite" aria-label="Tournament updates" className="sr-only">
          {announcement}
        </div>
        {actionError && (
          <div className="page-alerts">
            <Notice tone="error">{actionError}</Notice>
          </div>
        )}

        {status === 'NOT_STARTED' && (
          <section className="trn__start">
            <ScrollBox name="Checked-in players">
              <table className="data-table">
                <caption>Checked-in players</caption>
                <thead>
                  <tr>
                    <th scope="col">Player</th>
                  </tr>
                </thead>
                <tbody>
                  {data.candidates.map((c) => (
                    <tr key={c.registrationId}>
                      <td>{c.displayName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>
            {enoughPlayers ? (
              <div className="trn__startform">
                <div className="searchform__field">
                  <label htmlFor="rounds" className="lbl">
                    Rounds
                  </label>
                  <input
                    id="rounds"
                    type="number"
                    min={1}
                    max={data.maxRounds ?? undefined}
                    value={rounds}
                    onChange={(e) => setRounds(e.target.value)}
                    {...fieldErrorProps('rounds', fieldErrors)}
                  />
                  <FormFieldError field="rounds" details={fieldErrors} />
                  <p className="trn__help">
                    Up to {data.maxRounds} rounds for {data.candidates.length} players.
                  </p>
                </div>
                <button type="button" className="btn-big trn__button" onClick={start} disabled={busy !== null} aria-busy={busy === 'start'}>
                  {busy === 'start' ? 'Starting…' : 'START TOURNAMENT'}
                </button>
              </div>
            ) : (
              <>
                <p className="trn__help">At least 2 checked-in players are needed.</p>
                <button type="button" className="btn-big trn__button" disabled>
                  START TOURNAMENT
                </button>
              </>
            )}
          </section>
        )}

        {status !== 'NOT_STARTED' && currentRound !== null && (
          <>
            <section className="trn__round">
              <h2>
                Round {currentRound} of {data.rounds}
              </h2>
              <PairingsTable round={currentRound} matches={data.matches} withResult />
              {status === 'RUNNING' && (
                <div className="trn__results">
                  {data.matches.map(
                    (m) =>
                      m.b && (
                        <div key={m.id}>
                          <ResultControl
                            match={{ ...m, b: m.b }}
                            busy={busy}
                            errors={resultErrors?.matchId === m.id ? resultErrors.details : []}
                            onSave={save}
                          />
                        </div>
                      ),
                  )}
                </div>
              )}
              {status === 'FINISHED' && data.winner && <p className="trn__winner">Winner: {data.winner.displayName}</p>}
              {status === 'RUNNING' &&
                (lastRound ? (
                  <div className="trn__pair">
                    <p className="trn__help">All {data.rounds} rounds are paired.</p>
                    <button type="button" className="btn-big trn__button" onClick={finish} disabled={!data.roundComplete || busy !== null} aria-busy={busy === 'finish'}>
                      {busy === 'finish' ? 'Finishing…' : 'FINISH TOURNAMENT'}
                    </button>
                    {!data.roundComplete && <p className="trn__help">Enter every result to finish the tournament.</p>}
                  </div>
                ) : (
                  <div className="trn__pair">
                    <button type="button" className="btn-big trn__button" onClick={pair} disabled={!data.roundComplete || busy !== null} aria-busy={busy === 'pair'}>
                      {busy === 'pair' ? 'Pairing…' : `PAIR ROUND ${currentRound + 1}`}
                    </button>
                    {!data.roundComplete && <p className="trn__help">Enter every result to pair the next round.</p>}
                  </div>
                ))}
            </section>

            <section className="trn__standings">
              <ScrollBox name="Standings">
                <table className="data-table">
                  <caption>Standings</caption>
                  <thead>
                    <tr>
                      <th scope="col">Rank</th>
                      <th scope="col">Player</th>
                      <th scope="col">Points</th>
                      <th scope="col">Record</th>
                      <th scope="col">OMW%</th>
                      <th scope="col">GW%</th>
                      <th scope="col">OGW%</th>
                      <th scope="col">Drop</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.standings.map((s) => (
                      <tr key={s.entryId}>
                        <td className="tabular-nums">{s.rank}</td>
                        <td>{s.displayName}</td>
                        <td className="tabular-nums">{s.points}</td>
                        <td className="tabular-nums">
                          {s.wins}–{s.losses}–{s.draws}
                        </td>
                        <td className="tabular-nums">{pct(s.omw)}</td>
                        <td className="tabular-nums">{pct(s.gw)}</td>
                        <td className="tabular-nums">{pct(s.ogw)}</td>
                        <td>
                          {s.dropped ? (
                            <span className="trn__dropped">Dropped</span>
                          ) : status === 'RUNNING' ? (
                            <button
                              type="button"
                              className="btn-soft trn__button"
                              onClick={() => drop(s)}
                              disabled={busy !== null}
                              aria-busy={busy === `drop:${s.entryId}`}
                              aria-label={`Drop ${s.displayName}`}
                            >
                              {busy === `drop:${s.entryId}` ? 'Dropping…' : 'Drop'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollBox>
            </section>
          </>
        )}
      </div>
    </>
  )
}

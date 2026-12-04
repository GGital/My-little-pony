import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ACCEPT, isAbort, prepareImage, problemText, removeImage, uploadImage } from '../utils/image'
import { Icon } from './Icon'
import './BannerBox.css'

export interface BannerBoxProps {
  /** The saved event, or null while the event is still being created. */
  eventId: number | null
  bannerUrl: string | null
  /** After a banner is stored (its URL) or removed (null). */
  onUploaded: (url: string | null) => void
  /** Without an event id: the chosen picture, to upload after the first save (null when it is removed). */
  onPick?: (file: Blob | null) => void
}

type Phase = 'idle' | 'uploading' | 'error'

/**
 * The "Event banner" box of the create and edit forms (Sprint 3 contracts §6, the Store Branding prototype): empty (a drop
 * zone), uploading (a progress bar and Cancel), error (an alert that names the file and the fix, focus on the input) and
 * uploaded (a preview with the strips a wide screen crops shaded and the corner the logo covers outlined). On a saved event
 * a chosen file goes straight to E-25; on a new event it is kept and handed up, to be sent right after the first save.
 */
export const BannerBox: React.FC<BannerBoxProps> = ({ eventId, bannerUrl, onUploaded, onPick }) => {
  const [url, setUrl] = useState<string | null>(bannerUrl)
  const [pendingUrl, setPendingUrl] = useState<string | null>(null) // a picture chosen before the event exists
  const [phase, setPhase] = useState<Phase>('idle')
  const [fileName, setFileName] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [removeProblem, setRemoveProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<{ token: number; abort: AbortController | null }>({ token: 0, abort: null })

  useEffect(() => setUrl(bannerUrl), [bannerUrl])
  useEffect(() => () => request.current.abort?.abort(), [])
  // After a refusal, the file input has focus again so the next try is one key away (and a screen reader reads the alert).
  // A layout effect: focus moves in the same commit that shows the alert, not a moment after it.
  useLayoutEffect(() => {
    if (phase === 'error') input.current?.focus()
  }, [phase, problem])

  const shown = pendingUrl ?? url

  const pick = useCallback(
    async (file: File) => {
      const mine = ++request.current.token
      setProblem(null)
      setNote(null)
      setFileName(file.name)
      setPhase('uploading')
      try {
        const { blob, note: resized } = await prepareImage(file, 'banner')
        if (request.current.token !== mine) return
        setNote(resized)
        if (eventId === null) {
          setPendingUrl((old) => {
            if (old) URL.revokeObjectURL(old)
            return URL.createObjectURL(blob)
          })
          onPick?.(blob)
          setPhase('idle')
          return
        }
        const abort = new AbortController()
        request.current.abort = abort
        const stored = await uploadImage(`/api/organizer/events/${eventId}/banner`, blob, abort.signal)
        if (request.current.token !== mine) return
        setUrl(stored)
        setPhase('idle')
        onUploaded(stored)
      } catch (err) {
        if (request.current.token !== mine || isAbort(err)) return
        setProblem(problemText(file.name, err))
        setPhase('error')
      }
    },
    [eventId, onPick, onUploaded],
  )

  const cancel = () => {
    request.current.token++
    request.current.abort?.abort()
    setPhase('idle')
    setProblem(null)
  }

  const remove = async () => {
    if (eventId === null) {
      if (pendingUrl) URL.revokeObjectURL(pendingUrl)
      setPendingUrl(null)
      setNote(null)
      onPick?.(null)
      return
    }
    if (removing) return
    setRemoving(true)
    setRemoveProblem(null)
    try {
      await removeImage(`/api/organizer/events/${eventId}/banner`)
      setUrl(null)
      setNote(null)
      onUploaded(null)
    } catch (err) {
      setRemoveProblem(problemText('banner', err)) // the banner is still there, so the alert is shown with it
    } finally {
      setRemoving(false)
    }
  }

  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same file can be chosen again
    if (file && phase !== 'uploading') void pick(file)
  }
  const drop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file && phase !== 'uploading') void pick(file)
  }

  return (
    <section className="form-card banner-box" aria-labelledby="banner-title">
      <h2 id="banner-title">
        Event banner <span className="banner-box__optional">(optional)</span>
      </h2>
      <p className="field-hint banner-box__hint">
        A wide picture, 3 : 1, at least 1200 × 400 px. Leave text out of it: the event title is shown below the banner. Without one, players
        see a playmat pattern.
      </p>

      {phase === 'uploading' ? (
        <div className="banner-box__busy">
          <div className="banner-box__row">
            <span className="banner-box__file">{fileName}</span>
            {note && <span className="banner-box__note tabular-nums">{note}</span>}
          </div>
          <div className="banner-box__bar" role="progressbar" aria-label="Uploading banner">
            <div className="banner-box__bar-fill" />
          </div>
          <button type="button" className="btn-soft" onClick={cancel}>
            Cancel upload
          </button>
        </div>
      ) : phase === 'error' || !shown ? (
        <div>
          <label className={`banner-box__drop${phase === 'error' ? ' is-error' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
            {phase === 'error' ? (
              <span className="banner-box__drop-title">Choose another image</span>
            ) : (
              <>
                <Icon name="image" className="banner-box__icon" />
                <span className="banner-box__drop-title">
                  Drop an image here or <span className="banner-box__link">choose a file</span>
                </span>
                <span className="banner-box__drop-sub">JPG, PNG or WebP. Big photos are resized for you.</span>
              </>
            )}
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              aria-label="Event banner image"
              onChange={choose}
              {...(phase === 'error' ? { 'aria-invalid': true, 'aria-describedby': 'banner-error' } : {})}
            />
          </label>
          {phase === 'error' && problem && (
            <p id="banner-error" role="alert" className="banner-box__alert">
              <Icon name="alert" size="sm" />
              {problem}
            </p>
          )}
        </div>
      ) : (
        <div>
          <div className="banner-box__preview">
            <img src={shown} alt="" />
            {/* The strips a wide screen crops, and the corner the logo covers, as in the prototype. */}
            <div className="banner-box__strip banner-box__strip--top" data-testid="banner-strip-top" aria-hidden="true" />
            <div className="banner-box__strip banner-box__strip--bottom" data-testid="banner-strip-bottom" aria-hidden="true" />
            <div className="banner-box__corner" data-testid="banner-corner" aria-hidden="true" />
          </div>
          <p className="field-hint banner-box__hint">
            Shaded strips are cropped on wide screens. Your logo covers the dashed corner. Keep the important part in the clear middle.
          </p>
          {note && <p className="banner-box__note tabular-nums">{note}</p>}
          <div className="banner-box__actions">
            <label className="btn-soft banner-box__replace">
              Replace
              <input type="file" accept={ACCEPT} className="sr-only" onChange={choose} />
            </label>
            <button type="button" className="btn-soft btn-soft--danger" onClick={() => void remove()} disabled={removing} aria-busy={removing}>
              Remove banner
            </button>
          </div>
          {removeProblem && (
            <p role="alert" className="banner-box__alert">
              <Icon name="alert" size="sm" />
              {removeProblem}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

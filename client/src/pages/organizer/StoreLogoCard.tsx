import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import { Icon } from '../../components/Icon'
import { StoreLogo, initials } from '../../components/StoreLogo'
import { ACCEPT, prepareImage, problemText, removeImage, uploadImage } from '../../utils/image'
import './StoreLogoCard.css'

type Props = { name: string; url: string | null; onChange: (url: string | null) => void }

/** How many events would show the initials instead of the logo: not cancelled and not yet started (drafts included). */
const upcoming = (items: { status: string; startAt: string }[]) => items.filter((e) => e.status !== 'CANCELLED' && Date.parse(e.startAt) > Date.now()).length

/**
 * The "Store logo" card of `/organizer/store` (Sprint 3 contracts §6 Behaviour 1, FR-30; the Store Branding prototype):
 * the logo or the store's initials, Upload / Replace logo, and Remove, which asks first and says what changes. The file goes
 * to E-24 as it is, or scaled down in the browser when it is over the limit ("Resized from 7.2 MB to 0.6 MB").
 */
export const StoreLogoCard: React.FC<Props> = ({ name, url, onChange }) => {
  const [busy, setBusy] = useState<'idle' | 'uploading' | 'removing'>('idle')
  const [note, setNote] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [confirm, setConfirm] = useState<number | null | false>(false) // false = closed; null = open without a count
  const input = useRef<HTMLInputElement>(null)
  const removeButton = useRef<HTMLButtonElement>(null)
  const keepButton = useRef<HTMLButtonElement>(null)
  const working = useRef(false) // a second file while one is under way is ignored
  const [backToRemove, setBackToRemove] = useState(false)

  // After a refusal the file input has focus again, so the next try is one key away and the alert is read (AC-V-07).
  useLayoutEffect(() => {
    if (problem) input.current?.focus()
  }, [problem])
  useEffect(() => {
    if (confirm !== false) keepButton.current?.focus()
  }, [confirm])
  // After "Keep it" the Remove button is back on the page, and focus returns to it.
  useEffect(() => {
    if (backToRemove && confirm === false) {
      removeButton.current?.focus()
      setBackToRemove(false)
    }
  }, [backToRemove, confirm])

  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same file can be chosen again
    if (!file || working.current) return
    working.current = true
    setBusy('uploading')
    setProblem(null)
    setMessage(null)
    setNote(null)
    try {
      const { blob, note: resized } = await prepareImage(file, 'logo')
      setNote(resized)
      const stored = await uploadImage('/api/organizer/store/logo', blob)
      onChange(stored)
      setMessage('Logo saved.')
    } catch (err) {
      setProblem(problemText(file.name, err))
    } finally {
      working.current = false
      setBusy('idle')
    }
  }

  const ask = async () => {
    setAsking(true)
    setProblem(null)
    setMessage(null)
    try {
      setConfirm(upcoming((await api.get<{ items: { status: string; startAt: string }[] }>('/api/organizer/events')).items))
    } catch {
      setConfirm(null) // no count, the question is still asked
    } finally {
      setAsking(false)
    }
  }
  const keep = () => {
    setConfirm(false)
    setBackToRemove(true)
  }
  const remove = async () => {
    setConfirm(false)
    setBusy('removing')
    try {
      await removeImage('/api/organizer/store/logo')
      onChange(null)
      setNote(null)
      setMessage('Logo removed.')
    } catch (err) {
      setProblem(problemText(name, err))
    } finally {
      setBusy('idle')
    }
  }

  const sentence =
    confirm === false || confirm === null || confirm === 0 ? 'Your events' : confirm === 1 ? 'Your 1 upcoming event' : `Your ${confirm} upcoming events`
  const idle = busy === 'idle'

  return (
    <section className="form-card store-logo-card" aria-labelledby="store-logo-title">
      <h2 id="store-logo-title">Store logo</h2>
      <div className="store-logo-card__row">
        <StoreLogo name={name} url={url} size="xl" />
        <div className="store-logo-card__body">
          {confirm === false ? (
            <div className="store-logo-card__buttons">
              <label className="btn-soft store-logo-card__upload">
                <Icon name="upload" size="sm" />
                {busy === 'uploading' ? 'Uploading…' : url ? 'Replace logo' : 'Upload logo'}
                <input
                  ref={input}
                  type="file"
                  accept={ACCEPT}
                  className="sr-only"
                  onChange={(e) => void choose(e)}
                  disabled={!idle}
                  {...(problem ? { 'aria-invalid': true, 'aria-describedby': 'logo-error' } : {})}
                />
              </label>
              {url && (
                <button ref={removeButton} type="button" className="btn-soft btn-soft--danger" onClick={() => void ask()} disabled={!idle || asking} aria-busy={asking}>
                  Remove
                </button>
              )}
            </div>
          ) : (
            <div role="alertdialog" aria-labelledby="logo-remove-question" className="store-logo-card__confirm">
              <p id="logo-remove-question">
                Remove your logo? {sentence} will show {initials(name)} instead.
              </p>
              <div className="store-logo-card__buttons">
                <button type="button" className="btn-danger" onClick={() => void remove()}>
                  Remove logo
                </button>
                <button ref={keepButton} type="button" className="btn-soft" onClick={keep}>
                  Keep it
                </button>
              </div>
            </div>
          )}
          <p className="field-hint">Square PNG, JPG or WebP, at least 256 × 256 px. Large photos are resized for you. Without a logo we show your initials.</p>
          {note && <p className="store-logo-card__note tabular-nums">{note}</p>}
          {message && (
            <p role="status" className="store-logo-card__saved">
              {message}
            </p>
          )}
          {problem && (
            <p id="logo-error" role="alert" className="store-logo-card__alert">
              <Icon name="alert" size="sm" />
              {problem}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

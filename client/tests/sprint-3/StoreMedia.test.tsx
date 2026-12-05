import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { BannerBox } from '../../src/components/BannerBox'
import { StoreProfile } from '../../src/pages/organizer/StoreProfile'

// TEST-V-07 (C) · AC-V-07, UX-18 (Sprint 3 contracts §6 Behaviour 1–3, UI; NFR-09, NFR-10): the logo on the store profile
// and the banner box of the event forms, as in the Store Branding prototype. E-23, E-24, E-25 and E-07 are stubbed.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const error = (status: number, code: string, message: string, details?: { field: string; message: string }[]) =>
  json(status, { error: { code, message, ...(details ? { details } : {}) } })

const MB = 1024 * 1024
const LOGO_URL = 'http://localhost:3000/media/logos/11111111-1111-1111-1111-111111111111.webp'
const LOGO_URL_2 = 'http://localhost:3000/media/logos/22222222-2222-2222-2222-222222222222.webp'
const BANNER_URL = 'http://localhost:3000/media/banners/33333333-3333-3333-3333-333333333333.webp'
const STORE = { displayName: 'Quantum Cards', games: ['POKEMON'], contact: { phone: null, email: null, website: null, line: null }, logoUrl: null as string | null }
const file = (name: string, type: string, size = 1000) => new File([new Uint8Array(size)], name, { type })

type Call = { url: string; method: string; body: unknown; headers: Record<string, string>; signal?: AbortSignal | null }
/** Routes by URL and method, so a test never depends on the order of the page's calls. */
function stubApi(routes: Record<string, (call: Call) => Response | Promise<Response>>, store = STORE) {
  const calls: Call[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      body: init?.body,
      headers: (init?.headers ?? {}) as Record<string, string>,
      signal: init?.signal,
    }
    calls.push(call)
    const handler = routes[`${call.method} ${call.url}`]
    if (handler) return handler(call)
    if (call.method === 'GET' && call.url === '/api/organizer/store') return json(200, store)
    return error(404, 'NOT_FOUND', 'There is nothing here.')
  })
  return calls
}
const renderStore = () =>
  render(
    <MemoryRouter initialEntries={['/organizer/store']}>
      <Routes>
        <Route path="/organizer/store" element={<StoreProfile />} />
      </Routes>
    </MemoryRouter>,
  )
const choose = (input: HTMLElement, f: File) => fireEvent.change(input, { target: { files: [f] } })

/** A 4000 × 3000 photo drawn into a canvas that hands back a 0.6 MB WebP, as a real browser would. */
function stubCanvas() {
  const sizes: [number, number][] = []
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close: () => {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb, type) {
    sizes.push([this.width, this.height])
    cb(new Blob([new Uint8Array(Math.round(0.6 * MB))], { type: type ?? 'image/webp' }))
  })
  return sizes
}

beforeEach(() => {
  vi.useRealTimers()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('TEST-V-07 (C) the store logo on /organizer/store (AC-V-07, FR-30, UX-18)', () => {
  it('without a logo it shows the initials "QC", "Upload logo", and the hint with the smallest size', async () => {
    stubApi({})
    renderStore()
    expect(await screen.findByText('QC')).toBeInTheDocument()
    expect(screen.getByLabelText('Upload logo')).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp')
    expect(screen.getByText(/Square PNG, JPG or WebP, at least 256 × 256 px\. Large photos are resized for you\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(document.querySelector('.store-logo img')).toBeNull()
  })

  it('with a logo it shows the image (decorative) and "Replace logo" with "Remove"', async () => {
    stubApi({}, { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    expect(await screen.findByLabelText('Replace logo')).toBeInTheDocument()
    const img = document.querySelector('.store-logo img')!
    expect(img).toHaveAttribute('src', LOGO_URL)
    expect(img).toHaveAttribute('alt', '')
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
  })

  it('choosing a PNG sends E-24 as a raw PUT with the file and its type, then shows the new logo and says so', async () => {
    const calls = stubApi({ 'PUT /api/organizer/store/logo': () => json(200, { logoUrl: LOGO_URL }) })
    renderStore()
    const png = file('logo.png', 'image/png', 4000)
    choose(await screen.findByLabelText('Upload logo'), png)

    expect(await screen.findByText('Logo saved.')).toBeInTheDocument()
    const put = calls.find((c) => c.method === 'PUT')!
    expect(put.url).toBe('/api/organizer/store/logo')
    expect(put.body).toBe(png) // the bytes go as they are: no JSON, no multipart
    expect(put.headers['Content-Type']).toBe('image/png')
    expect(document.querySelector('.store-logo img')).toHaveAttribute('src', LOGO_URL)
    expect(screen.getByLabelText('Replace logo')).toBeInTheDocument()
  })

  it('a 7.2 MB photo is resized in the browser first: at most 1600 × 1600, WebP, and "Resized from 7.2 MB to 0.6 MB" is shown', async () => {
    const sizes = stubCanvas()
    const calls = stubApi({ 'PUT /api/organizer/store/logo': () => json(200, { logoUrl: LOGO_URL }) })
    renderStore()
    choose(await screen.findByLabelText('Upload logo'), file('big-photo.jpg', 'image/jpeg', Math.round(7.2 * MB)))

    expect(await screen.findByText('Resized from 7.2 MB to 0.6 MB')).toBeInTheDocument()
    expect(sizes).toEqual([[1600, 1200]]) // 4000 × 3000 scaled to fit 1600 × 1600
    const put = calls.find((c) => c.method === 'PUT')!
    expect((put.body as Blob).type).toBe('image/webp')
    expect((put.body as Blob).size).toBe(Math.round(0.6 * MB))
    expect(put.headers['Content-Type']).toBe('image/webp')
    expect(await screen.findByText('Logo saved.')).toBeInTheDocument()
  })

  it('a photo under the limit is not resized and says nothing about it', async () => {
    const sizes = stubCanvas()
    stubApi({ 'PUT /api/organizer/store/logo': () => json(200, { logoUrl: LOGO_URL }) })
    renderStore()
    choose(await screen.findByLabelText('Upload logo'), file('small.png', 'image/png', 200_000))
    await screen.findByText('Logo saved.')
    expect(sizes).toEqual([])
    expect(screen.queryByText(/Resized from/)).not.toBeInTheDocument()
  })

  it('a GIF is refused before anything is sent: an alert names the file and the fix, and focus goes back to the file input', async () => {
    const calls = stubApi({})
    renderStore()
    const input = await screen.findByLabelText('Upload logo')
    choose(input, file('flyer.gif', 'image/gif'))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('"flyer.gif" is a GIF, so it can\'t be used. Choose a JPG, PNG or WebP image.')
    expect(input).toHaveFocus()
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)
  })

  it('a file that is not an image gets its own sentence, also with focus on the input', async () => {
    stubApi({})
    renderStore()
    const input = await screen.findByLabelText('Upload logo')
    choose(input, file('notes.txt', 'text/plain'))
    expect(await screen.findByRole('alert')).toHaveTextContent('"notes.txt" is not an image. Choose a JPG, PNG or WebP image.')
    expect(input).toHaveFocus()
  })

  it('an answer from the server (422 too small) is shown in the same alert, naming the file, and the old logo stays', async () => {
    stubApi(
      { 'PUT /api/organizer/store/logo': () => error(422, 'IMAGE_TOO_SMALL', 'That image is too small.', [{ field: 'image', message: 'Use an image at least 256 × 256 pixels.' }]) },
      { ...STORE, logoUrl: LOGO_URL },
    )
    renderStore()
    const input = await screen.findByLabelText('Replace logo')
    choose(input, file('tiny.png', 'image/png'))
    expect(await screen.findByRole('alert')).toHaveTextContent('"tiny.png" can\'t be used. Use an image at least 256 × 256 pixels.')
    expect(input).toHaveFocus()
    expect(document.querySelector('.store-logo img')).toHaveAttribute('src', LOGO_URL)
  })

  it('a 400 that has no field message shows the server\'s sentence', async () => {
    stubApi({ 'PUT /api/organizer/store/logo': () => error(400, 'IMAGE_UNREADABLE', "We couldn't read this image.") })
    renderStore()
    choose(await screen.findByLabelText('Upload logo'), file('broken.png', 'image/png'))
    expect(await screen.findByRole('alert')).toHaveTextContent('"broken.png" can\'t be used. We couldn\'t read this image.')
  })

  it('the button says it is busy while the upload runs, and a second file is not sent meanwhile', async () => {
    let answer: (r: Response) => void = () => {}
    const calls = stubApi({ 'PUT /api/organizer/store/logo': () => new Promise<Response>((resolve) => (answer = resolve)) })
    renderStore()
    const input = await screen.findByLabelText('Upload logo')
    choose(input, file('one.png', 'image/png'))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    expect(screen.getByText('Uploading…')).toBeInTheDocument()
    choose(input, file('two.png', 'image/png'))
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1)
    await act(async () => answer(json(200, { logoUrl: LOGO_URL })))
    expect(await screen.findByText('Logo saved.')).toBeInTheDocument()
  })
})

describe('TEST-V-07 (C) Remove logo asks first (AC-V-07, design-direction §5.4 Destructive actions)', () => {
  const events = {
    items: [
      { id: 1, title: 'A', status: 'PUBLISHED', startAt: '2099-01-01T10:00:00.000Z' },
      { id: 2, title: 'B', status: 'PUBLISHED', startAt: '2099-02-01T10:00:00.000Z' },
      { id: 3, title: 'C', status: 'CANCELLED', startAt: '2099-03-01T10:00:00.000Z' },
      { id: 4, title: 'D', status: 'PUBLISHED', startAt: '2001-01-01T10:00:00.000Z' },
      { id: 5, title: 'E', status: 'DRAFT', startAt: '2099-04-01T10:00:00.000Z' },
    ],
  }
  const routes = (extra: Record<string, (c: Call) => Response> = {}) => ({
    'GET /api/organizer/events': () => json(200, events),
    'DELETE /api/organizer/store/logo': () => new Response(null, { status: 204 }),
    ...extra,
  })

  it('Remove asks "Remove your logo? Your 3 upcoming events will show QC instead." (cancelled and past events are not counted)', async () => {
    stubApi(routes(), { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Remove your logo? Your 3 upcoming events will show QC instead.')
    expect(within(dialog).getByRole('button', { name: 'Remove logo' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Keep it' })).toBeInTheDocument()
  })

  it('Keep it changes nothing: no request, the dialog closes, the logo and the Remove button are still there, focus returns to Remove', async () => {
    const calls = stubApi(routes(), { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    expect(document.querySelector('.store-logo img')).toHaveAttribute('src', LOGO_URL)
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus()
  })

  it('then Remove logo sends DELETE E-24, shows the initials again and says "Logo removed."', async () => {
    const calls = stubApi(routes(), { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove logo' }))

    expect(await screen.findByText('Logo removed.')).toBeInTheDocument()
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
    expect(calls.find((c) => c.method === 'DELETE')!.url).toBe('/api/organizer/store/logo')
    expect(screen.getByText('QC')).toBeInTheDocument()
    expect(document.querySelector('.store-logo img')).toBeNull()
    expect(screen.getByLabelText('Upload logo')).toBeInTheDocument()
  })

  it('with one upcoming event the sentence is singular; with none it does not count', async () => {
    stubApi(routes({ 'GET /api/organizer/events': () => json(200, { items: [events.items[0]] }) }), { ...STORE, logoUrl: LOGO_URL })
    const first = renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Your 1 upcoming event will show QC instead.')
    first.unmount()
    vi.restoreAllMocks()
    stubApi(routes({ 'GET /api/organizer/events': () => json(200, { items: [] }) }), { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Remove your logo? Your events will show QC instead.')
  })

  it('a failed DELETE keeps the logo and shows the message', async () => {
    stubApi(routes({ 'DELETE /api/organizer/store/logo': () => error(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.') }), { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove logo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    expect(document.querySelector('.store-logo img')).toHaveAttribute('src', LOGO_URL)
  })

  it('a second upload replaces the logo shown without a reload', async () => {
    stubApi({ 'PUT /api/organizer/store/logo': () => json(200, { logoUrl: LOGO_URL_2 }) }, { ...STORE, logoUrl: LOGO_URL })
    renderStore()
    choose(await screen.findByLabelText('Replace logo'), file('new.png', 'image/png'))
    await screen.findByText('Logo saved.')
    expect(document.querySelector('.store-logo img')).toHaveAttribute('src', LOGO_URL_2)
  })
})

describe('TEST-V-07 (C) the banner box of the event forms (AC-V-07, FR-31)', () => {
  const renderBox = (props: Partial<React.ComponentProps<typeof BannerBox>> = {}) => {
    const onUploaded = vi.fn()
    const onPick = vi.fn()
    const view = render(<BannerBox eventId={5} bannerUrl={null} onUploaded={onUploaded} onPick={onPick} {...props} />)
    return { onUploaded, onPick, ...view }
  }
  const input = () => screen.getByLabelText('Event banner image')

  it('empty: a drop zone with its words, the file types, and the 3 : 1 hint', () => {
    renderBox()
    expect(screen.getByText(/Drop an image here or/)).toBeInTheDocument()
    expect(screen.getByText('choose a file')).toBeInTheDocument()
    expect(screen.getByText('JPG, PNG or WebP. Big photos are resized for you.')).toBeInTheDocument()
    expect(input()).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp')
    expect(screen.getByText(/A wide picture, 3 : 1, at least 1200 × 400 px/)).toBeInTheDocument()
  })

  it('on a saved event the file goes straight to E-25 as a raw PUT; the box shows "Uploading…" with a progress bar and Cancel upload, then the preview', async () => {
    let answer: (r: Response) => void = () => {}
    const calls = stubApi({ 'PUT /api/organizer/events/5/banner': () => new Promise<Response>((resolve) => (answer = resolve)) })
    const { onUploaded } = renderBox()
    const jpg = file('friday-night.jpg', 'image/jpeg', 300_000)
    choose(input(), jpg)

    const bar = await screen.findByRole('progressbar', { name: 'Uploading banner' })
    expect(bar).toBeInTheDocument()
    expect(screen.getByText('friday-night.jpg')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel upload' })).toBeInTheDocument()
    const put = calls.find((c) => c.method === 'PUT')!
    expect(put.body).toBe(jpg)
    expect(put.headers['Content-Type']).toBe('image/jpeg')

    await act(async () => answer(json(200, { bannerUrl: BANNER_URL })))
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(BANNER_URL))
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove banner' })).toBeInTheDocument()
    expect(screen.getByLabelText('Replace')).toBeInTheDocument()
  })

  it('Cancel upload aborts the request and returns to the empty drop zone with no error', async () => {
    const calls = stubApi({ 'PUT /api/organizer/events/5/banner': () => new Promise<Response>(() => {}) })
    const { onUploaded } = renderBox()
    choose(input(), file('slow.jpg', 'image/jpeg'))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel upload' }))

    expect(calls.find((c) => c.method === 'PUT')!.signal?.aborted).toBe(true)
    expect(await screen.findByText(/Drop an image here or/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(onUploaded).not.toHaveBeenCalled()
  })

  it('a large photo is resized to at most 2400 × 800 first and the row says "Resized from 7.2 MB to 0.6 MB"', async () => {
    const sizes = stubCanvas()
    vi.stubGlobal('createImageBitmap', async () => ({ width: 6000, height: 3000, close: () => {} }))
    stubApi({ 'PUT /api/organizer/events/5/banner': () => json(200, { bannerUrl: BANNER_URL }) })
    renderBox()
    choose(input(), file('friday-night.jpg', 'image/jpeg', Math.round(7.2 * MB)))
    expect(await screen.findByText('Resized from 7.2 MB to 0.6 MB')).toBeInTheDocument()
    expect(sizes).toEqual([[1600, 800]]) // 6000 × 3000 scaled to fit 2400 × 800
  })

  it('the preview shades the strips a wide screen crops, outlines the corner the logo covers, and tells the owner what that means', () => {
    renderBox({ bannerUrl: BANNER_URL })
    expect(document.querySelector('.banner-box__preview img')).toHaveAttribute('src', BANNER_URL)
    for (const id of ['banner-strip-top', 'banner-strip-bottom', 'banner-corner']) {
      const el = screen.getByTestId(id)
      expect(el).toHaveAttribute('aria-hidden', 'true')
    }
    expect(screen.getByText('Shaded strips are cropped on wide screens. Your logo covers the dashed corner. Keep the important part in the clear middle.')).toBeInTheDocument()
  })

  it('a GIF is an alert that names the file and the fix, the input has focus and is marked invalid, and nothing is sent', async () => {
    const calls = stubApi({})
    renderBox()
    choose(input(), file('flyer.gif', 'image/gif'))
    expect(await screen.findByRole('alert')).toHaveTextContent('"flyer.gif" is a GIF, so it can\'t be used. Choose a JPG, PNG or WebP image.')
    expect(input()).toHaveFocus()
    expect(input()).toHaveAttribute('aria-invalid', 'true')
    expect(input().getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    expect(calls).toHaveLength(0)
  })

  it('Remove banner sends DELETE E-25 and returns to the empty box', async () => {
    const calls = stubApi({ 'DELETE /api/organizer/events/5/banner': () => new Response(null, { status: 204 }) })
    const { onUploaded } = renderBox({ bannerUrl: BANNER_URL })
    fireEvent.click(screen.getByRole('button', { name: 'Remove banner' }))
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith(null))
    expect(calls.find((c) => c.method === 'DELETE')!.url).toBe('/api/organizer/events/5/banner')
    expect(await screen.findByText(/Drop an image here or/)).toBeInTheDocument()
  })

  it('on a new event (no id yet) nothing is sent: the box keeps the picture, shows it, and hands the file up to be uploaded after the first save', async () => {
    const calls = stubApi({})
    stubCanvas()
    const { onPick, onUploaded } = renderBox({ eventId: null })
    const png = file('mat.png', 'image/png', 50_000)
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    choose(input(), png)

    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1))
    expect(onPick.mock.calls[0]![0]).toBe(png)
    expect(calls).toHaveLength(0)
    expect(onUploaded).not.toHaveBeenCalled()
    expect(document.querySelector('.banner-box__preview img')).toHaveAttribute('src', 'blob:preview')
    fireEvent.click(screen.getByRole('button', { name: 'Remove banner' }))
    expect(onPick).toHaveBeenLastCalledWith(null)
    expect(calls).toHaveLength(0) // nothing was ever stored, so there is nothing to delete
  })
})

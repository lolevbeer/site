import { afterEach, expect, it, vi } from 'vitest'
import { monitorImages } from '@/lib/utils/image-monitor'
import { captureMessage } from '@/lib/utils/report-error'

vi.mock('@/lib/utils/report-error', () => ({ captureMessage: vi.fn() }))

let stop: () => void
const optimized = '/_next/image?url=%2Fprivate-photo.jpg&w=384&q=75'
function fail(src: string) {
  const image = document.createElement('img')
  image.src = src
  document.body.append(image)
  image.dispatchEvent(new Event('error'))
}

afterEach(() => {
  stop()
  document.body.replaceChildren()
  history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('counts a failed preload and hydration retries once without including image or page queries', () => {
  history.replaceState(null, '', '/beer/origen-ii?campaign=private')
  fail(optimized)
  Object.defineProperty(document.images[0], 'complete', { value: true })
  stop = monitorImages()
  fail(optimized)
  expect(captureMessage).toHaveBeenCalledTimes(1)
  expect(captureMessage).toHaveBeenCalledWith('Browser image load failed', expect.objectContaining({
    tags: { image_source: 'optimizer', image_signal: 'unconfirmed', image_page: '/beer/origen-ii' },
  }))
  expect(JSON.stringify(vi.mocked(captureMessage).mock.calls)).not.toContain('private')
})

it('reports the selected responsive candidate and latest resource without leaking URL details', () => {
  const asset = 'https://store.public.blob.vercel-storage.com/private/Beer%20Can.webp?token=secret'
  const selected = `${location.origin}/_next/image?url=${encodeURIComponent(asset)}&w=640&q=75`
  const getEntriesByName = vi.fn().mockReturnValue([
    { transferSize: 300, responseStatus: 404 },
    { transferSize: 342, encodedBodySize: 42, decodedBodySize: 42, responseStatus: 200,
      duration: 93.4, nextHopProtocol: 'h2' },
  ])
  vi.stubGlobal('performance', { getEntriesByName })
  stop = monitorImages()
  const image = document.createElement('img')
  image.src = optimized
  Object.defineProperty(image, 'currentSrc', { value: selected })
  document.body.append(image)
  image.dispatchEvent(new Event('error'))
  fail(optimized)
  expect(getEntriesByName).toHaveBeenCalledWith(selected, 'resource')
  expect(captureMessage).toHaveBeenCalledTimes(1)
  expect(vi.mocked(captureMessage).mock.calls[0][1]).toMatchObject({
    contexts: { image: {
      filename: 'Beer_Can.webp', requested_width: 640, quality: 75, http_status: 200,
      transfer_bytes: 342, encoded_body_bytes: 42, decoded_body_bytes: 42,
      duration_ms: 93, protocol: 'h2',
    } },
  })
  expect(JSON.stringify(vi.mocked(captureMessage).mock.calls)).not.toMatch(/secret|private|blob\.vercel/)
})

it('preserves crop dimensions and zero bytes without treating a hidden HTTP status as a response', () => {
  vi.stubGlobal('performance', {
    getEntriesByName: () => [{ transferSize: 0, responseStatus: 0, duration: 5 }],
  })
  stop = monitorImages()
  fail('https://images.untp.beer/crop?width=192&height=192&url=https://assets.untappd.com/photos/2026/photo.jpg')
  const hint = vi.mocked(captureMessage).mock.calls[0][1]
  expect(hint).toMatchObject({ contexts: { image: {
    filename: 'photo.jpg', requested_width: 192, requested_height: 192, transfer_bytes: 0,
  } } })
  expect(JSON.stringify(hint)).not.toContain('http_status')
})

it.each(['https://example.org/secret.jpg', '/images/secret%2Fphoto.png', '/images/secret%ZZ.jpg'])(
  'keeps the failure but omits unsafe names and invalid sizes without resource timing: %s',
  (asset) => {
    vi.stubGlobal('performance', {})
    stop = monitorImages()
    fail(`/_next/image?url=${encodeURIComponent(asset)}&w=secret&q=75`)
    const hint = vi.mocked(captureMessage).mock.calls[0][1]
    expect(hint).toMatchObject({ contexts: { image: { quality: 75 } } })
    expect(JSON.stringify(hint)).not.toMatch(/secret|filename|requested_width|http_status|transfer_bytes/)
  },
)

it('separates interacted failures from automation, review thumbnails and later page visits', () => {
  const browser = { webdriver: false, userActivation: { hasBeenActive: true } }
  vi.stubGlobal('navigator', browser)
  stop = monitorImages()
  fail(optimized)
  fail('https://images.untp.beer/crop?url=photo')
  history.replaceState(null, '', '/beer/parabellum')
  fail(optimized)
  browser.webdriver = true
  fail(optimized)
  expect(vi.mocked(captureMessage).mock.calls.map(([, hint]) => hint)).toMatchObject([
    { fingerprint: ['browser-image', 'optimizer', 'interacted'] },
    { fingerprint: ['browser-image', 'review', 'interacted'] },
    { fingerprint: ['browser-image', 'optimizer', 'interacted'] },
    { fingerprint: ['browser-image', 'optimizer', 'automation'] },
  ])
})

it('ignores unrelated resources and lookalike origins', () => {
  stop = monitorImages()
  fail('https://example.org/_next/image?url=photo')
  fail('https://images.untp.beer.example.org/crop?url=photo')
  window.dispatchEvent(new Event('error'))
  expect(captureMessage).not.toHaveBeenCalled()
})

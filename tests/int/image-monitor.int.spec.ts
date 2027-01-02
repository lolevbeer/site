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

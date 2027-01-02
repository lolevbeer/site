import { captureMessage } from './report-error'

function imageSource(image: HTMLImageElement) {
  const src = image.currentSrc || image.src
  if (src.startsWith(`${location.origin}/_next/image?`)) return 'optimizer'
  if (src.startsWith('https://images.untp.beer/crop?')) return 'review'
}

function browserSignal() {
  if (navigator.webdriver) return 'automation'
  return navigator.userActivation?.hasBeenActive ? 'interacted' : 'unconfirmed'
}

/** Resource errors don't bubble. Observe before React replaces the failed image. */
export function monitorImages() {
  const reported = new Set<string>()

  function report(image: HTMLImageElement) {
    const source = imageSource(image)
    if (!source) return

    const page = location.pathname
    const signal = browserSignal()
    // A single outage can affect every thumbnail, and Next may retry on hydration.
    const key = `${page}:${source}:${signal}`
    if (reported.has(key)) return
    reported.add(key)

    captureMessage('Browser image load failed', {
      level: signal === 'interacted' ? 'warning' : 'info',
      fingerprint: ['browser-image', source, signal],
      tags: { image_source: source, image_signal: signal, image_page: page },
    })
  }

  function onError(event: Event) {
    if (event.target instanceof HTMLImageElement) report(event.target)
  }

  window.addEventListener('error', onError, true)
  // The preload scanner can finish before client instrumentation starts.
  for (const image of document.images) {
    if (image.complete && !image.naturalWidth) report(image)
  }
  return () => window.removeEventListener('error', onError, true)
}

import { captureMessage } from './report-error'

function imageSource(src: string) {
  if (src.startsWith(`${location.origin}/_next/image?`)) return 'optimizer'
  if (src.startsWith('https://images.untp.beer/crop?')) return 'review'
}

// Only public asset paths are safe to name. Never forward a full URL, query,
// upload directory, or the image's alt text (which can include a reviewer).
function publicFilename(raw: string | null) {
  if (!raw) return
  try {
    const url = new URL(raw, location.origin)
    const local = url.origin === location.origin &&
      /^\/(?:images|api\/media\/file|_next\/static\/media)\//.test(url.pathname)
    const blob = url.hostname.endsWith('.public.blob.vercel-storage.com')
    const review = ['assets.untappd.com', 'untappd.s3.amazonaws.com'].includes(url.hostname) &&
      url.pathname.startsWith('/photos/')
    if (!local && !blob && !review) return

    const name = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf('/') + 1))
    if (!/^[^/\\?#]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(name)) return
    return name.replace(/[^\w.-]+/g, '_').slice(-100)
  } catch {
    // Malformed URLs and percent escapes must not break error reporting.
    return
  }
}

function requestedSize(value: string | null) {
  return value && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : undefined
}

function imageDetails(src: string, source: 'optimizer' | 'review') {
  const params = new URL(src).searchParams
  // A preload may have fetched the image. Use the latest matching resource,
  // not an unrelated entry or the fallback src of a responsive image.
  // The DOM typing doesn't narrow entries by the 'resource' filter.
  const timing = performance.getEntriesByName?.(src, 'resource').at(-1) as
    | PerformanceResourceTiming
    | undefined
  return {
    filename: publicFilename(params.get('url')),
    requested_width: requestedSize(params.get(source === 'optimizer' ? 'w' : 'width')),
    requested_height: source === 'review' ? requestedSize(params.get('height')) : undefined,
    quality: source === 'optimizer' ? requestedSize(params.get('q')) : undefined,
    http_status: timing?.responseStatus || undefined,
    transfer_bytes: timing?.transferSize,
    encoded_body_bytes: timing?.encodedBodySize,
    decoded_body_bytes: timing?.decodedBodySize,
    duration_ms: timing && Math.round(timing.duration),
    protocol: timing?.nextHopProtocol || undefined,
  }
}

function browserSignal() {
  if (navigator.webdriver) return 'automation'
  return navigator.userActivation?.hasBeenActive ? 'interacted' : 'unconfirmed'
}

/** Resource errors don't bubble. Observe before React replaces the failed image. */
export function monitorImages() {
  const reported = new Set<string>()

  function report(image: HTMLImageElement) {
    const src = image.currentSrc || image.src
    const source = imageSource(src)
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
      contexts: { image: imageDetails(src, source) },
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

import { NextResponse, type NextRequest } from 'next/server'
import { allowedImageWidthFor } from '@/lib/utils/image-width'
import { reviewThumbnail } from '@/lib/utils/review-thumbnail'

/** Cached pages and crawlers still request retired widths and double-optimized photos. */
export function proxy(request: NextRequest) {
  const source = request.nextUrl.searchParams.get('url')
  const thumbnail = source && reviewThumbnail(source)
  if (thumbnail) return imageRedirect(thumbnail)
  if (source?.startsWith('https://images.untp.beer/crop?')) return NextResponse.next()

  const url = request.nextUrl.clone()
  const params = url.searchParams
  // Some crawlers copy the HTML-escaped separators from an img src verbatim.
  const escaped = !params.has('w') && !params.has('q') && params.has('amp;w') && params.has('amp;q')
  if (escaped) {
    params.set('w', params.get('amp;w')!)
    params.set('q', params.get('amp;q')!)
    params.delete('amp;w')
    params.delete('amp;q')
  }
  const width = allowedImageWidthFor(Number(params.get('w')))
  if (width !== null) params.set('w', String(width))
  if (width === null && !escaped) return NextResponse.next()
  url.pathname = '/_next/image'
  return imageRedirect(url.toString())
}

function imageRedirect(url: string) {
  // 307 and a day's cache: cheap to repeat, and nothing pins the target if the
  // width list changes again.
  const response = NextResponse.redirect(url, 307)
  response.headers.set('Cache-Control', 'public, max-age=86400, s-maxage=86400')
  return response
}

export const config = {
  matcher: [
    {
      // Must stay a literal for build-time analysis; mirrors RETIRED_IMAGE_WIDTHS.
      source: '/_next/image',
      has: [{ type: 'query', key: 'w', value: '(750|1080|2048|3840)' }],
    },
    {
      source: '/_next/image',
      has: [{ type: 'query', key: 'url', value: 'https://images\\.untp\\.beer/crop[?].*' }],
    },
    {
      source: '/_next/image',
      has: [
        { type: 'query', key: 'amp;w', value: '[0-9]+' },
        { type: 'query', key: 'amp;q', value: '[0-9]+' },
      ],
    },
    // Vercel handles /_next/image before Proxy, unlike a standalone Next server.
    { source: '/legacy/image' },
  ],
}

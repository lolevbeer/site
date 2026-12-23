import { NextRequest, NextResponse } from 'next/server'
import { menuStreamBody } from '@/lib/utils/menu-stream-response'
import { getMenuByUrl } from '@/lib/utils/payload-api'

/**
 * Menu polling endpoint for the /m displays.
 *
 * Cached on Vercel's CDN until the menu changes, so a display's poll almost
 * never runs this function:
 * - `force-static` with no prerendered params caches each menu URL on its
 *   first request.
 * - getMenuByUrl's cache tags (`kiosk-menus`, `menu-<url>`) attach to
 *   that cached response, so the Payload hooks expire it when a menu or
 *   a beer on it (`menu-<url>`), its location or a product (`kiosk-menus`)
 *   changes. `kiosk-menus` and `menu-<url>` are hard-expired, so the first
 *   fetch after the save gets the fresh menu, including the fetch triggered by
 *   an Ably notification.
 * - The hourly fallback refresh matches getMenuByUrl's own and only covers a
 *   missed tag expiry. A new deployment's `deployId` (which reloads displays)
 *   does not wait for it: the deploy webhook's push sends displays to
 *   `./fresh`. If that push is lost, this fallback is the upper bound.
 *
 * A display told to refetch by an Ably push uses the uncached `./fresh` route
 * instead; see there for why.
 *
 * The response depends only on the menu, never the clock, so it stays
 * cacheable: displays work out their day/night theme themselves.
 */
export const dynamic = 'force-static'
export const revalidate = 3600

/** No menus are prerendered at build; each is cached on its first request. */
export function generateStaticParams() {
  return []
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ url: string }> }) {
  const { url } = await params

  // A failed fetch throws (getMenuByUrl logs it and Sentry's onRequestError
  // captures it) rather than answering 500, so a failed refresh keeps serving
  // the last good cached menu instead of caching an error.
  const menu = await getMenuByUrl(url)

  if (!menu) {
    return NextResponse.json({ error: 'Menu not found' }, { status: 404 })
  }

  return NextResponse.json(menuStreamBody(menu))
}

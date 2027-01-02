/**
 * Shared Untappd utilities for fetching beer data and reviews.
 * Uses HTML scraping (no official API) - fragile by nature.
 * Includes rate-limit detection and error reporting via Sentry.
 */

import * as Sentry from '@sentry/nextjs'
import { logger } from '@/lib/utils/logger'

export const UNTAPPD_FETCH_TIMEOUT_MS = 10_000
export const UNTAPPD_MAX_BODY_BYTES = 5 * 1024 * 1024

const UNTAPPD_BEER_PATH = /^\/b\/[a-z0-9][a-z0-9-]*\/\d+\/?$/
const UNTAPPD_HOSTS = new Set(['untappd.com', 'www.untappd.com'])

/** Returns a canonical Untappd beer URL, or null without performing I/O. */
export function normalizeUntappdBeerUrl(input: string): URL | null {
  const isRelativeBeerPath = input.startsWith('/b/')
  // URL normalizes away a default port (:443), so reject explicit ports before parsing.
  if (!isRelativeBeerPath && /^https?:\/\/[^/?#]*:\d*(?:[/?#]|$)/i.test(input)) return null

  try {
    const parsed = isRelativeBeerPath ? new URL(input, 'https://untappd.com') : new URL(input)
    if (parsed.protocol !== 'https:') return null
    if (!UNTAPPD_HOSTS.has(parsed.hostname)) return null
    if (parsed.username || parsed.password || parsed.port) return null
    if (!UNTAPPD_BEER_PATH.test(parsed.pathname)) return null
    return new URL(parsed.pathname.replace(/\/$/, ''), 'https://untappd.com')
  } catch {
    return null
  }
}

async function discardResponseBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined)
}

async function readBoundedText(response: Response): Promise<string | null> {
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > UNTAPPD_MAX_BODY_BYTES) {
    await discardResponseBody(response)
    return null
  }
  if (!response.body) return response.text()

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > UNTAPPD_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks).toString('utf8')
}

export interface UntappdReview {
  username: string
  rating: number
  text: string
  date?: string
  url?: string
  image?: string
}

export interface UntappdData {
  rating: number | null
  ratingCount: number | null
  positiveReviews: UntappdReview[]
  /**
   * Set when the request itself failed (rate limit, 5xx, network error, dead
   * URL, or a skipped request because the circuit is open) rather than the page
   * simply having no rating; absent on success. See `PERMANENT_STATUSES` for
   * what separates the two kinds and why the distinction matters.
   */
  failure?: 'retryable' | 'permanent'
  /** Only present on HTTP 429. Zero means the caller should use its own backoff. */
  retryAfterMs?: number
}

/**
 * HTTP statuses treated as permanent for a single beer URL. Everything else —
 * 429, 403, 5xx, network errors, an open circuit — is assumed transient and
 * worth a retry.
 *
 * Do not put a dead link back in the retry set: a stale 404 cannot recover.
 */
const PERMANENT_STATUSES = new Set([404, 410])

export function retryAfterMs(header: string | null): number {
  if (!header) return 0
  const now = Date.now()
  // Date.parse also accepts malformed delta-seconds such as "-99" as years.
  if (!/^\d+$/.test(header)) {
    const deadline = header.endsWith('GMT') ? Date.parse(header) : NaN
    return deadline > now ? deadline - now : 0
  }
  const delay = Number(header) * 1000
  return delay > 0 && Number.isFinite(new Date(now + delay).getTime()) ? delay : 0
}

/** Tracks consecutive failures for circuit breaker logic */
let consecutiveFailures = 0
const MAX_CONSECUTIVE_FAILURES = 5

/** How long an open circuit blocks requests before it closes on its own. */
export const UNTAPPD_CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000
let circuitOpenedAt = 0

/**
 * Check if the circuit breaker is open (too many consecutive failures).
 * It closes after the cooldown, because a warm instance may never see the job's
 * reset and an open circuit makes no request that could succeed and reset it.
 */
export function isCircuitOpen(): boolean {
  if (consecutiveFailures < MAX_CONSECUTIVE_FAILURES) return false
  if (Date.now() - circuitOpenedAt < UNTAPPD_CIRCUIT_COOLDOWN_MS) return true
  resetCircuit()
  return false
}

/**
 * Reset the circuit breaker (call after a successful request)
 */
export function resetCircuit(): void {
  consecutiveFailures = 0
}

/**
 * Fetch Untappd rating, rating count, and Lolev-toasted reviews from beer page.
 * Includes rate-limit detection and circuit breaker pattern.
 */
export async function fetchUntappdData(
  url: string,
  reportFailure?: (reason: string) => void,
): Promise<UntappdData> {
  const canonicalUrl = normalizeUntappdBeerUrl(url)
  const failed = (failure: 'retryable' | 'permanent', reason: string): UntappdData => {
    if (failure === 'retryable' && reason !== 'circuit_open') {
      consecutiveFailures++
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) circuitOpenedAt = Date.now()
    }
    // Batch callers aggregate failures instead of sending one Sentry event per beer.
    if (reportFailure) reportFailure(reason)
    else logger.warn('Untappd fetch failed', { reason, path: canonicalUrl?.pathname })
    return { rating: null, ratingCount: null, positiveReviews: [], failure }
  }

  if (!canonicalUrl) return failed('permanent', 'invalid_url')
  const fullUrl = canonicalUrl.toString()

  // Circuit breaker: skip requests if too many consecutive failures. The beer
  // itself is fine — the run was cut short — so this is retryable.
  if (isCircuitOpen()) return failed('retryable', 'circuit_open')

  let stage = 'network'
  try {
    const response = await fetch(fullUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(UNTAPPD_FETCH_TIMEOUT_MS),
    })

    if (!response.ok) {
      await discardResponseBody(response)
      // Redirects need a canonical link update, not a retry or a follow.
      const permanent =
        (response.status >= 300 && response.status < 400) || PERMANENT_STATUSES.has(response.status)
      const result = failed(permanent ? 'permanent' : 'retryable', `http_${response.status}`)
      if (response.status === 429) {
        result.retryAfterMs = retryAfterMs(response.headers.get('retry-after'))
      }
      return result
    }

    const html = await readBoundedText(response)
    if (html === null) return failed('permanent', 'body_too_large')

    stage = 'parse'
    // Detect if Untappd changed their markup (no rating div found on a page that should have one)
    const hasRatingDiv = html.includes('class="caps"')
    if (!hasRatingDiv && html.length > 1000) {
      Sentry.captureMessage('Untappd HTML structure may have changed - rating div not found', {
        level: 'warning',
        extra: { url: fullUrl, htmlLength: html.length },
      })
    }

    // Extract rating
    let rating: number | null = null
    const ratingMatch = html.match(/<div[^>]*class="caps"[^>]*data-rating="([^"]+)"/)
    if (ratingMatch?.[1]) {
      const parsed = parseFloat(ratingMatch[1])
      if (!isNaN(parsed)) rating = parsed
    }

    // Extract rating count (e.g., "3,381 Ratings")
    let ratingCount: number | null = null
    const countMatch = html.match(/([\d,]+)\s*Ratings/i)
    if (countMatch?.[1]) {
      const parsed = parseInt(countMatch[1].replace(/,/g, ''), 10)
      if (!isNaN(parsed)) ratingCount = parsed
    }

    // Extract reviews that Lolev has toasted (liked)
    const positiveReviews: UntappdReview[] = []
    const checkinRegex =
      /<div[^>]*class="item\s*"[^>]*id="checkin_(\d+)"[^>]*>([\s\S]*?)(?=<div[^>]*class="item\s*"[^>]*id="checkin_|$)/gi
    let checkinMatch

    while ((checkinMatch = checkinRegex.exec(html)) !== null) {
      const checkinId = checkinMatch[1]
      const checkinHtml = checkinMatch[2]

      // Check if Lolev has toasted this checkin (brewery ID 519872)
      const hasLolevToast = /class="user-toasts[^"]*"[^>]*href="\/brewery\/519872"/.test(
        checkinHtml,
      )
      if (!hasLolevToast) continue

      // Extract rating from caps div
      const checkinRatingMatch = checkinHtml.match(
        /<div[^>]*class="caps[^"]*"[^>]*data-rating="([\d.]+)"/,
      )
      const checkinRating = checkinRatingMatch ? parseFloat(checkinRatingMatch[1]) : 0

      // Extract comment text - skip reviews without comments
      const commentMatch = checkinHtml.match(/<p[^>]*class="comment-text"[^>]*>([\s\S]*?)<\/p>/i)
      const text = commentMatch ? commentMatch[1].trim() : ''
      if (!text) continue

      // Extract username
      const usernameMatch = checkinHtml.match(/<a[^>]*class="user"[^>]*>([^<]+)<\/a>/i)
      const username = usernameMatch ? usernameMatch[1].trim() : 'Anonymous'

      // Build checkin URL
      const userMatch = checkinHtml.match(/href="(\/user\/[^"]+)"[^>]*class="user"/)
      const checkinUrl = userMatch
        ? `https://untappd.com${userMatch[1]}/checkin/${checkinId}`
        : `https://untappd.com/user/checkin/${checkinId}`

      // Extract date
      const dateMatch = checkinHtml.match(/<a[^>]*class="time[^"]*"[^>]*>([^<]+)<\/a>/i)
      const date = dateMatch ? dateMatch[1].trim() : undefined

      // Extract image
      const imageMatch = checkinHtml.match(
        /<p[^>]*class="photo"[^>]*>[\s\S]*?<img[^>]*src="([^"]+)"/,
      )
      const image = imageMatch ? imageMatch[1] : undefined

      positiveReviews.push({ username, rating: checkinRating, text, date, url: checkinUrl, image })
    }

    // Success - reset circuit breaker
    resetCircuit()

    return { rating, ratingCount, positiveReviews }
  } catch (error) {
    const timeout = error instanceof DOMException && error.name === 'TimeoutError'
    return failed('retryable', timeout ? 'timeout' : stage)
  }
}

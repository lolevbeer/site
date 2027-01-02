import type { Payload, TaskConfig, TaskHandlerArgs } from 'payload'
import { fetchUntappdData, isCircuitOpen, resetCircuit } from '@/src/utils/untappd'
import { logger } from '@/lib/utils/logger'
import { syncBeerReviews } from '@/src/utils/beer-reviews'

export interface UntappdSyncResult {
  total: number
  updated: number
  skipped: number
  /** Retryable failures: rate limit, 5xx, network error. These fail the task. */
  errors: number
  /**
   * Permanently unreachable beer URLs (404/410). Reported and left for a human
   * to fix, never failed over — see `PERMANENT_STATUSES` in `utils/untappd`.
   */
  unavailable: number
  circuitBroken: boolean
}

const RETRIES = 2
const RATE_LIMIT_BACKOFF_MS = 15 * 60_000

export async function runUntappdRatingsSync(
  payload: Payload,
  job?: TaskHandlerArgs<'syncUntappdRatings'>['job'],
): Promise<UntappdSyncResult> {
  resetCircuit()

  // Payload snapshots the task input in each attempt's log, not in the original
  // queued input. Use the latest checkpoint, even if beer ordering has changed.
  const previous = job?.log?.at(-1)?.input
  const remaining =
    previous &&
    typeof previous === 'object' &&
    'remainingBeerIds' in previous &&
    Array.isArray(previous.remainingBeerIds)
      ? previous.remainingBeerIds
      : undefined
  // Preserve the checkpoint even if loading the beer documents fails.
  if (job && remaining) Object.assign(job.input, { remainingBeerIds: remaining })

  const beers = await payload.find({
    collection: 'beers',
    where: {
      untappd: { exists: true },
      ...(remaining && { id: { in: remaining } }),
    },
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })

  const results: UntappdSyncResult = {
    total: beers.docs.length,
    updated: 0,
    skipped: 0,
    errors: 0,
    unavailable: 0,
    circuitBroken: false,
  }

  const pending: string[] = []
  let rateLimitDelay: number | undefined
  const failures: Record<string, number> = {}
  const recordFailure = (reason: string) => {
    failures[reason] = (failures[reason] ?? 0) + 1
  }

  for (const [index, beer] of beers.docs.entries()) {
    if (!beer.untappd) {
      results.skipped++
      continue
    }

    if (isCircuitOpen()) {
      results.circuitBroken = true
      break
    }

    try {
      const { rating, ratingCount, positiveReviews, failure, retryAfterMs } =
        await fetchUntappdData(beer.untappd, recordFailure)

      if (failure === 'permanent') {
        logger.info('Untappd link needs attention', { beerId: beer.id, name: beer.name })
        results.unavailable++
        continue
      }

      if (failure) {
        results.errors++
        pending.push(beer.id)
        if (retryAfterMs !== undefined) {
          rateLimitDelay = retryAfterMs
          break
        }
        continue
      }

      if (rating === null) {
        results.skipped++
        continue
      }

      const imported = await syncBeerReviews({ beerId: beer.id, payload, reviews: positiveReviews })
      const ratingChanged = rating !== beer.untappdRating
      const countChanged = ratingCount !== null && ratingCount !== beer.untappdRatingCount

      if (!ratingChanged && !countChanged) {
        if (imported) results.updated++
        else results.skipped++
        continue
      }

      await payload.update({
        collection: 'beers',
        id: beer.id,
        overrideAccess: true,
        data: {
          untappdRating: rating,
          ...(ratingCount !== null ? { untappdRatingCount: ratingCount } : {}),
        },
        context: { skipRevalidate: true },
      })

      results.updated++
    } catch (error) {
      pending.push(beer.id)
      recordFailure('beer_update')
      logger.error(`Error updating beer ${beer.name}:`, error)
      results.errors++
    } finally {
      // Untappd is scraped without an official API; keep requests deliberately
      // slow. In `finally` so the skip paths above (`continue`) are paced too —
      // a mostly-unchanged catalog would otherwise be scraped in a tight burst.
      // Nothing follows the last beer, so don't pace it.
      if (rateLimitDelay === undefined && index < beers.docs.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
  }

  const processed = results.updated + results.skipped + results.errors + results.unavailable
  for (let i = processed; i < beers.docs.length; i++) pending.push(beers.docs[i].id)
  results.skipped += beers.docs.length - processed

  const attempt = job?.totalTried ?? 0
  let retryAt: string | undefined
  if (job && pending.length && attempt < RETRIES) {
    // Payload writes the failed input and the later of waitUntil and its built-in
    // backoff together under the worker lease. No second job or in-function sleep.
    Object.assign(job.input, { remainingBeerIds: pending })
    if (rateLimitDelay !== undefined) {
      const delay = Math.max(rateLimitDelay, RATE_LIMIT_BACKOFF_MS * 2 ** attempt)
      retryAt = new Date(Date.now() + delay).toISOString()
      job.waitUntil = retryAt
    }
  }

  const summary = { ...results, failures, pending: pending.length, retryAt }
  if (results.errors || results.circuitBroken) logger.error('Untappd sync incomplete', summary)
  else if (results.unavailable) logger.warn('Untappd sync has unavailable links', summary)
  else logger.info('Untappd sync complete', summary)

  return results
}

export const syncUntappdRatingsTask: TaskConfig = {
  slug: 'syncUntappdRatings',
  label: 'Sync Untappd Ratings',
  inputSchema: [],
  outputSchema: [
    { name: 'total', type: 'number', required: true },
    { name: 'updated', type: 'number', required: true },
    { name: 'skipped', type: 'number', required: true },
    { name: 'errors', type: 'number', required: true },
    { name: 'unavailable', type: 'number', required: true },
    { name: 'circuitBroken', type: 'checkbox', required: true },
  ],
  retries: {
    attempts: RETRIES,
    backoff: { type: 'exponential', delay: 60_000 },
  },
  schedule: [{ cron: '0 0 6 * * *', queue: 'maintenance' }],
  /**
   * Throws only for *retryable* trouble — a rate limit, 5xx, network error, or
   * the circuit breaker cutting the run short — so the `retries` above actually
   * run instead of the job being recorded as a success over stale data.
   *
   * Permanently dead beer URLs (404/410) land in `unavailable` and are logged
   * rather than thrown; see `PERMANENT_STATUSES` in `utils/untappd` for why.
   */
  handler: async ({ req, job }) => {
    const output = await runUntappdRatingsSync(req.payload, job)

    if (output.errors > 0 || output.circuitBroken) {
      throw new Error(
        `Untappd sync incomplete: ${output.errors} retryable error(s), ${output.skipped} skipped` +
          (output.circuitBroken ? ', circuit breaker opened' : ''),
      )
    }

    return { output }
  },
}

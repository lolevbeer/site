/**
 * Payload Jobs Queue / Untappd batching:
 * - unchanged beers produce no writes
 * - changed beers suppress per-document revalidation
 * - the Vercel cron wakes the scheduled queue and invalidates once per job run
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

const find = vi.fn()
const update = vi.fn()
const handleSchedules = vi.fn()
const runJobs = vi.fn()

vi.mock('payload', () => ({
  createPayloadRequest: vi.fn(async ({ context }) => ({ context })),
  getPayload: vi.fn(async () => ({
    find,
    update,
    jobs: { handleSchedules, run: runJobs },
  })),
}))
vi.mock('@/src/payload.config', () => ({ default: {} }))

const revalidateTag = vi.fn()
const revalidatePath = vi.fn()
vi.mock('next/cache', () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}))

const fetchUntappdData = vi.fn()
vi.mock('@/src/utils/untappd', () => ({
  fetchUntappdData: (...args: unknown[]) => fetchUntappdData(...args),
  isCircuitOpen: () => false,
  resetCircuit: () => {},
}))

vi.mock('@/lib/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { NextRequest } from 'next/server'
import { logger } from '@/lib/utils/logger'
import { GET } from '@/src/app/api/cron/sync-untappd/route'
import { runUntappdRatingsSync, syncUntappdRatingsTask } from '@/src/jobs/sync-untappd-ratings'

const cronRequest = () =>
  new NextRequest('http://localhost/api/cron/sync-untappd', {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  })

const payload = { find, update } as unknown as Payload

/** Transient failure (rate limit / 5xx / network): worth a retry. */
const FAILED_UNTAPPD = {
  rating: null,
  ratingCount: null,
  positiveReviews: [],
  failure: 'retryable' as const,
}

/** Permanent failure (404/410 on a delisted beer): retrying cannot help. */
const UNAVAILABLE_UNTAPPD = {
  rating: null,
  ratingCount: null,
  positiveReviews: [],
  failure: 'permanent' as const,
}

function beerDoc({
  id,
  name,
  untappd,
  untappdRating = 4,
  untappdRatingCount = 100,
}: {
  id: string
  name: string
  untappd: string
  untappdRating?: number | null
  untappdRatingCount?: number | null
}) {
  return {
    id,
    name,
    untappd,
    untappdRating,
    untappdRatingCount,
  }
}

const RATE_LIMITED_BEER = beerDoc({
  id: 'b1',
  name: 'Rate limited',
  untappd: 'https://untappd.com/b/rate-limited',
})

const DEAD_URL_BEER = beerDoc({
  id: 'b1',
  name: 'Delisted',
  untappd: 'https://untappd.com/b/gone',
})

/** Drains the pending pacing timers (installed by `beforeEach`) so `task` can settle. */
async function drainTimers<T>(task: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return task
}

beforeEach(() => {
  process.env.CRON_SECRET = 'test-secret'
  find.mockReset()
  update.mockReset()
  handleSchedules.mockReset()
  runJobs.mockReset()
  revalidateTag.mockReset()
  revalidatePath.mockReset()
  fetchUntappdData.mockReset()
})

describe('sync-untappd job task', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('imports a new review without saving a beer whose rating is unchanged', async () => {
    const create = vi.fn()
    find.mockResolvedValueOnce({ docs: [DEAD_URL_BEER] }).mockResolvedValueOnce({ docs: [] })
    fetchUntappdData.mockResolvedValue({
      rating: 4,
      ratingCount: 100,
      positiveReviews: [{ url: 'https://untappd.com/c/1', text: 'Great', rating: 4 }],
    })
    const result = await runUntappdRatingsSync({ find, create, update } as unknown as Payload)
    expect(result).toMatchObject({ updated: 1, errors: 0 })
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'beer-reviews',
        data: expect.objectContaining({ beer: 'b1', text: 'Great' }),
      }),
    )
    expect(update).not.toHaveBeenCalled()
  })

  it('skips unchanged beers and updates changed ones with per-document revalidation disabled', async () => {
    find.mockResolvedValue({
      docs: [
        beerDoc({ id: 'b1', name: 'Unchanged', untappd: 'https://untappd.com/b/unchanged' }),
        beerDoc({
          id: 'b2',
          name: 'Changed',
          untappd: 'https://untappd.com/b/changed',
          untappdRating: 3.5,
        }),
      ],
    })
    fetchUntappdData.mockResolvedValue({ rating: 4, ratingCount: 100, positiveReviews: [] })
    update.mockResolvedValue({})

    await expect(drainTimers(runUntappdRatingsSync(payload))).resolves.toMatchObject({
      updated: 1,
      skipped: 1,
      errors: 0,
    })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'b2', context: { skipRevalidate: true } }),
    )
  })

  it('paces skipped beers as well as updated ones', async () => {
    // Every branch below the fetch must wait: a mostly-unchanged catalog would
    // otherwise be scraped in a tight burst and trip Untappd's rate limits.
    find.mockResolvedValue({
      docs: [
        beerDoc({ id: 'b1', name: 'Unchanged', untappd: 'https://untappd.com/b/unchanged' }),
        beerDoc({
          id: 'b2',
          name: 'No rating',
          untappd: 'https://untappd.com/b/no-rating',
          untappdRating: null,
          untappdRatingCount: null,
        }),
      ],
    })
    fetchUntappdData
      .mockResolvedValueOnce({ rating: 4, ratingCount: 100, positiveReviews: [] })
      .mockResolvedValueOnce({ rating: null, ratingCount: null, positiveReviews: [] })

    const started = Date.now()
    await expect(drainTimers(runUntappdRatingsSync(payload))).resolves.toMatchObject({
      updated: 0,
      skipped: 2,
      errors: 0,
    })
    // Both beers take the skip path, and N beers pause N-1 times (nothing
    // follows the last one), so one 500 ms pause proves skips are paced.
    expect(Date.now() - started).toBeGreaterThanOrEqual(500)
  })

  it('counts failed requests as errors rather than silent skips', async () => {
    find.mockResolvedValue({
      docs: [RATE_LIMITED_BEER],
    })
    fetchUntappdData.mockResolvedValue(FAILED_UNTAPPD)

    await expect(drainTimers(runUntappdRatingsSync(payload))).resolves.toMatchObject({
      updated: 0,
      skipped: 0,
      errors: 1,
    })
    expect(update).not.toHaveBeenCalled()
  })

  it('reports one breakdown for a batch with repeated upstream failures', async () => {
    find.mockResolvedValue({ docs: [RATE_LIMITED_BEER, RATE_LIMITED_BEER, DEAD_URL_BEER] })
    vi.mocked(logger.error).mockClear()
    fetchUntappdData.mockImplementation((url, report) => {
      const dead = url === DEAD_URL_BEER.untappd
      report(dead ? 'http_404' : 'http_429')
      return dead ? UNAVAILABLE_UNTAPPD : FAILED_UNTAPPD
    })
    await drainTimers(runUntappdRatingsSync(payload))
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      'Untappd sync incomplete',
      expect.objectContaining({
        errors: 2,
        unavailable: 1,
        failures: { http_429: 2, http_404: 1 },
      }),
    )
  })

  it('throws from the task handler so Payload runs its configured retries', async () => {
    find.mockResolvedValue({
      docs: [RATE_LIMITED_BEER],
    })
    fetchUntappdData.mockResolvedValue(FAILED_UNTAPPD)

    const handler = syncUntappdRatingsTask.handler as (args: {
      req: { payload: Payload }
    }) => Promise<unknown>

    // Inlined rather than using `drainTimers`: awaiting the drain before
    // attaching `.rejects` would surface the rejection as unhandled.
    const result = handler({ req: { payload } })
    const assertion = expect(result).rejects.toThrow(/incomplete/i)
    await vi.runAllTimersAsync()
    await assertion
  })

  it('reports a permanently dead beer URL without counting it as a retryable error', async () => {
    find.mockResolvedValue({ docs: [DEAD_URL_BEER] })
    fetchUntappdData.mockResolvedValue(UNAVAILABLE_UNTAPPD)

    await expect(drainTimers(runUntappdRatingsSync(payload))).resolves.toMatchObject({
      updated: 0,
      skipped: 0,
      errors: 0,
      unavailable: 1,
    })
    expect(update).not.toHaveBeenCalled()
  })

  it('does not fail the task over a dead URL, which no retry could fix', async () => {
    // A 404 on one stale link used to fail every nightly run forever, and each
    // retry re-scraped the whole catalogue to reach the same dead link.
    find.mockResolvedValue({ docs: [DEAD_URL_BEER] })
    fetchUntappdData.mockResolvedValue(UNAVAILABLE_UNTAPPD)

    const handler = syncUntappdRatingsTask.handler as (args: {
      req: { payload: Payload }
    }) => Promise<{ output: { unavailable: number } }>

    await expect(drainTimers(handler({ req: { payload } }))).resolves.toMatchObject({
      output: { unavailable: 1, errors: 0 },
    })
  })

  it('does not write when ratings, counts, and reviews are unchanged', async () => {
    find.mockResolvedValue({
      docs: [beerDoc({ id: 'b1', name: 'Unchanged', untappd: 'https://untappd.com/b/unchanged' })],
    })
    fetchUntappdData.mockResolvedValue({ rating: 4, ratingCount: 100, positiveReviews: [] })

    await expect(drainTimers(runUntappdRatingsSync(payload))).resolves.toMatchObject({
      updated: 0,
      skipped: 1,
    })
    expect(update).not.toHaveBeenCalled()
  })
})

describe('sync-untappd cron runner', () => {
  it('schedules and runs one maintenance job with one cache invalidation batch', async () => {
    handleSchedules.mockResolvedValue({ queued: [{}], skipped: [], errored: [] })
    runJobs.mockResolvedValue({
      jobStatus: { 'job-1': { status: 'success' } },
      remainingJobsFromQueried: 0,
    })

    const response = await GET(cronRequest())

    expect(response.status).toBe(200)
    expect(handleSchedules).toHaveBeenCalledWith({ queue: 'maintenance' })
    expect(runJobs).toHaveBeenCalledTimes(1)
    expect(runJobs).toHaveBeenCalledWith({
      queue: 'maintenance',
      limit: 1,
      sequential: true,
      overrideAccess: true,
      where: { taskSlug: { equals: 'syncUntappdRatings' } },
    })
    // 'kiosk-menus' refreshes the TV menu displays after the nightly sync.
    expect(revalidateTag.mock.calls.map((call) => call[0]).sort()).toEqual([
      'beers',
      'coming-soon',
      'kiosk-menus',
      'menus',
    ])
    expect(revalidatePath.mock.calls.map((call) => call[0]).sort()).toEqual([
      '/',
      '/beer',
      '/beer/[variant]',
    ])
    // The beer detail pages are 3600s ISR, so the dynamic segment must be
    // invalidated as a route — a tag alone leaves last night's rating up.
    expect(revalidatePath).toHaveBeenCalledWith('/beer/[variant]', 'page')
  })

  it('leaves the beer caches alone when only another maintenance job ran', async () => {
    handleSchedules.mockResolvedValue({ queued: [], skipped: [], errored: [] })
    runJobs
      .mockResolvedValueOnce({ jobStatus: {} })
      .mockResolvedValueOnce({ jobStatus: { hours: { status: 'error' } } })

    const response = await GET(cronRequest())

    expect(runJobs).toHaveBeenLastCalledWith(
      expect.objectContaining({
        req: { context: { revalidateReviewPages: true } },
        where: { taskSlug: { not_equals: 'syncUntappdRatings' } },
      }),
    )
    // The other job's failure still fails the wake.
    expect(response.status).toBe(503)
    expect(revalidateTag).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('rejects a missing cron secret configuration', async () => {
    delete process.env.CRON_SECRET
    const response = await GET(
      new NextRequest('http://localhost/api/cron/sync-untappd', {
        headers: { authorization: 'Bearer undefined' },
      }),
    )

    expect(response.status).toBe(401)
    expect(handleSchedules).not.toHaveBeenCalled()
  })
})

it.each(['error', 'error-reached-max-retries'])(
  'cron reports %s without a false success',
  async (status) => {
    handleSchedules.mockResolvedValue({ queued: [], skipped: [], errored: [] })
    runJobs.mockResolvedValue({ jobStatus: { j: { status } } })
    const response = await GET(cronRequest())
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ success: false })
  },
)
it('cron reports scheduling failures but accepts successful no-work runs', async () => {
  handleSchedules.mockResolvedValue({ queued: [], skipped: [], errored: [{}] })
  runJobs.mockResolvedValue({ jobStatus: {} })
  expect((await GET(cronRequest())).status).toBe(503)
  handleSchedules.mockResolvedValue({ queued: [], skipped: [], errored: [] })
  expect((await GET(cronRequest())).status).toBe(200)
})

import { NextRequest, NextResponse } from 'next/server'
import { createPayloadRequest, getPayload } from 'payload'
import config from '@/src/payload.config'
import { revalidateForCollection } from '@/src/plugins/revalidation-plugin'
import { syncUntappdRatingsTask } from '@/src/jobs/sync-untappd-ratings'
import { logger } from '@/lib/utils/logger'
import { isCronRequest } from '../authorize'

const QUEUE = 'maintenance'

/**
 * Vercel wakes maintenance every five minutes from 06:00 to 07:55 UTC. Give ratings
 * (06:00) and its retries a full invocation. Otherwise run one review photo batch
 * (starting 06:05) or Google hours check (06:30), in queue order.
 */
export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const payload = await getPayload({ config })
    const scheduled = await payload.jobs.handleSchedules({ queue: QUEUE })
    const options = { queue: QUEUE, limit: 1, sequential: true }
    const ratings = await payload.jobs.run({
      ...options,
      overrideAccess: true,
      where: { taskSlug: { equals: syncUntappdRatingsTask.slug } },
    })
    let jobStatus = ratings.jobStatus ?? {}
    if (Object.keys(jobStatus).length) {
      revalidateForCollection('beers')
    } else {
      // Only the Next runner can use the collection's per-review ISR hook.
      const req = await createPayloadRequest({ payload, context: { revalidateReviewPages: true } })
      const other = await payload.jobs.run({
        ...options,
        overrideAccess: true,
        req,
        where: { taskSlug: { not_equals: syncUntappdRatingsTask.slug } },
      })
      jobStatus = other.jobStatus ?? {}
    }
    const run = { jobStatus }

    const success =
      scheduled.errored.length === 0 &&
      Object.values(run.jobStatus).every((job) => job.status === 'success')
    return NextResponse.json(
      {
        success,
        scheduled: {
          queued: scheduled.queued.length,
          skipped: scheduled.skipped.length,
          errored: scheduled.errored.length,
        },
        run,
      },
      { status: success ? 200 : 503 },
    )
  } catch (error) {
    logger.error('Maintenance jobs runner error:', error)
    return NextResponse.json({ error: 'Failed to run maintenance jobs' }, { status: 500 })
  }
}

export const maxDuration = 300

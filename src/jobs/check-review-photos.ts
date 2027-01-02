import {
  commitTransaction,
  initTransaction,
  killTransaction,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'
import { logger } from '@/lib/utils/logger'
import { reviewThumbnail } from '@/lib/utils/review-thumbnail'
import { retryAfterMs } from '@/src/utils/untappd'

const BATCH_SIZE = 400
const MAX_CANDIDATES = 5
const DEAD = new Set([403, 404, 410])

type Candidate = { id: string; externalImageUrl: string; thumbnail: string }

// Use GET like the browser, but never download the full-size photo or follow a redirect.
async function probe(url: string): Promise<'missing' | 'healthy' | 'unknown' | { retry: number }> {
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
    })
    await response.body?.cancel()
    if (response.status === 429) {
      return { retry: retryAfterMs(response.headers.get('retry-after')) }
    }
    if (DEAD.has(response.status)) return 'missing'
    if (response.status === 200 && response.headers.get('content-type')?.startsWith('image/')) {
      return 'healthy'
    }
  } catch {
    // A transport error says nothing about whether the photo still exists.
  }
  return 'unknown'
}

// Only hold a transaction during the re-read and write, never during network checks.
async function clearConfirmed(req: PayloadRequest, confirmed: Candidate[]) {
  if (!confirmed.length) return 0
  if (!(await initTransaction(req))) throw new Error('Review photo cleanup requires a transaction')
  let removed = 0
  try {
    for (const photo of confirmed) {
      const current = await req.payload.findByID({
        collection: 'beer-reviews',
        id: photo.id,
        depth: 0,
        disableErrors: true,
        select: { externalImageUrl: true },
        overrideAccess: true,
        req,
      })
      if (current?.externalImageUrl !== photo.externalImageUrl) continue
      await req.payload.update({
        collection: 'beer-reviews',
        id: photo.id,
        data: { externalImageUrl: null },
        depth: 0,
        overrideAccess: true,
        overrideLock: false,
        req,
        context: { skipRevalidate: !req.context.revalidateReviewPages },
      })
      removed++
    }
    await commitTransaction(req)
    return removed
  } catch (error) {
    await killTransaction(req)
    throw error
  }
}

export const checkReviewPhotosTask: TaskConfig<'checkReviewPhotos'> = {
  slug: 'checkReviewPhotos',
  label: 'Check Untappd review photos',
  schedule: [{ cron: '0 5 6 * * *', queue: 'maintenance' }],
  retries: { attempts: 2, backoff: { type: 'exponential', delay: 15 * 60_000 } },
  inputSchema: [{ name: 'after', type: 'text' }],
  outputSchema: [
    { name: 'checked', type: 'number', required: true },
    { name: 'removed', type: 'number', required: true },
    { name: 'inconclusive', type: 'number', required: true },
    { name: 'skipped', type: 'number', required: true },
  ],
  handler: async ({ req, input, job }) => {
    // Keyset pagination: clearing a URL removes the row from the next query.
    const { docs } = await req.payload.find({
      collection: 'beer-reviews',
      depth: 0,
      sort: 'id',
      limit: BATCH_SIZE + 1,
      select: { externalImageUrl: true },
      where: {
        externalImageUrl: { exists: true, not_equals: '' },
        ...(input.after && { id: { greater_than: input.after } }),
      },
      overrideAccess: true,
      req,
    })
    const output = { checked: 0, removed: 0, inconclusive: 0, skipped: 0 }
    const candidates: Candidate[] = []
    const deadline = Date.now() + 150_000
    let nextRequest = 0
    async function check(url: string) {
      const wait = nextRequest - Date.now()
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
      nextRequest = Date.now() + 150
      const result = await probe(url)
      if (typeof result === 'object') {
        job.waitUntil = new Date(Date.now() + Math.max(result.retry, 15 * 60_000)).toISOString()
        throw new Error('Untappd review photos rate limited')
      }
      return result
    }

    let visited = 0
    let healthy = 0
    for (const review of docs) {
      if (visited === BATCH_SIZE || Date.now() >= deadline) break
      visited++
      const { id, externalImageUrl } = review
      const thumbnail = externalImageUrl && reviewThumbnail(externalImageUrl)
      if (!externalImageUrl || !thumbnail) {
        output.skipped++
        continue
      }
      const result = await check(thumbnail)
      output.checked++
      if (result === 'healthy') healthy++
      else if (result === 'unknown') output.inconclusive++
      else {
        candidates.push({ id, externalImageUrl, thumbnail })
      }
      if (candidates.length > MAX_CANDIDATES || output.inconclusive > MAX_CANDIDATES) {
        throw new Error('Abnormal Untappd photo failure count; cleanup paused')
      }
    }

    const confirmed: Candidate[] = []
    for (const candidate of candidates) {
      // Require a healthy control, an independently missing original and a repeat
      // thumbnail failure. Only unwrap the canonical URL built by reviewThumbnail.
      const original = new URL(candidate.thumbnail).searchParams.get('url')!
      if (
        healthy &&
        (await check(original)) === 'missing' &&
        (await check(candidate.thumbnail)) === 'missing'
      ) {
        confirmed.push(candidate)
      } else {
        output.inconclusive++
      }
    }
    output.removed = await clearConfirmed(req, confirmed)
    output.skipped += confirmed.length - output.removed
    if (output.inconclusive) logger.warn('Untappd review photos left unchanged', output)
    if (visited < docs.length) {
      await req.payload.jobs.queue({
        task: 'checkReviewPhotos',
        queue: 'maintenance',
        input: { after: docs[visited - 1].id },
        meta: { scheduled: true },
        overrideAccess: true,
        req,
      })
    }
    return { output }
  },
}

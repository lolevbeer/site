// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { checkReviewPhotosTask } from '@/src/jobs/check-review-photos'
import { reviewThumbnail } from '@/lib/utils/review-thumbnail'

vi.mock('@/lib/utils/logger', () => ({ logger: { warn: vi.fn() } }))
const original = 'https://untappd.s3.amazonaws.com/photos/2026_01_02/abc.jpg'
const photo = {
  id: 'hidden',
  externalImageUrl: `https://images.untp.beer/crop?width=640&url=${encodeURIComponent(original)}`,
}
const control = {
  id: 'good',
  externalImageUrl: 'https://assets.untappd.com/photos/2026_01_02/good.jpg',
}
const fetchPhoto = vi.fn()
const update = vi.fn()
const find = vi.fn()
const findByID = vi.fn()
const queue = vi.fn()
const db = { beginTransaction: vi.fn(), commitTransaction: vi.fn(), rollbackTransaction: vi.fn() }
const job: { waitUntil?: string } = {}

function response(status: number) {
  return new Response(null, {
    status,
    headers: { 'content-type': 'image/jpeg', 'retry-after': '1800' },
  })
}

async function run(after?: string) {
  const req = {
    context: { revalidateReviewPages: true },
    payload: { db, find, findByID, update, jobs: { queue } },
  }
  const { handler } = checkReviewPhotosTask
  if (typeof handler !== 'function') throw new Error('Expected a task handler')
  const result = handler({ req, job, input: { after } } as never)
  const timers = vi.runAllTimersAsync()
  const [batch] = await Promise.all([result, timers])
  return batch.output
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchPhoto)
  vi.resetAllMocks()
  delete job.waitUntil
  db.beginTransaction.mockResolvedValue('transaction')
  find.mockResolvedValue({ docs: [control, photo] })
  findByID.mockResolvedValue(photo)
  fetchPhoto.mockResolvedValueOnce(response(200)).mockResolvedValue(response(403))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([403, 404, 410])(
  'clears only the confirmed photo after repeated %i responses',
  async (status) => {
    fetchPhoto.mockResolvedValue(response(status))
    expect(await run()).toMatchObject({ checked: 2, removed: 1 })
    const thumb = reviewThumbnail(photo.externalImageUrl)
    expect(fetchPhoto.mock.calls.map(([url]) => url)).toEqual([
      reviewThumbnail(control.externalImageUrl),
      thumb,
      original,
      thumb,
    ])
    expect(update).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        collection: 'beer-reviews',
        id: photo.id,
        data: { externalImageUrl: null },
        overrideLock: false,
        context: { skipRevalidate: false },
      }),
    )
    expect(db.commitTransaction).toHaveBeenCalledWith('transaction')
  },
)

it.each([[403, 200], [403, 403, 200], [500], [302], [403, 503]])(
  'preserves inconclusive checks (%j)',
  async (...statuses) => {
    for (const status of statuses) fetchPhoto.mockResolvedValueOnce(response(status))
    expect(await run()).toMatchObject({ removed: 0, inconclusive: 1 })
    expect(update).not.toHaveBeenCalled()
  },
)

it('does not follow redirects or request arbitrary URLs and preserves network failures', async () => {
  find.mockResolvedValue({
    docs: [
      control,
      photo,
      {
        id: 'bad',
        externalImageUrl: 'https://images.untp.beer/crop?url=https://example.com/a.jpg',
      },
    ],
  })
  fetchPhoto.mockRejectedValueOnce(new Error('timeout'))
  expect(await run()).toMatchObject({ removed: 0, inconclusive: 1, skipped: 1 })
  expect(fetchPhoto).toHaveBeenCalledTimes(2)
  expect(fetchPhoto).toHaveBeenCalledWith(
    reviewThumbnail(photo.externalImageUrl),
    expect.objectContaining({ redirect: 'manual', cache: 'no-store' }),
  )
})

it('preserves a replacement photo saved during the network checks', async () => {
  findByID.mockResolvedValue({ ...photo, externalImageUrl: control.externalImageUrl })
  expect(await run()).toMatchObject({ removed: 0, skipped: 1 })
  expect(update).not.toHaveBeenCalled()
})

it('rolls back when a review is locked', async () => {
  update.mockRejectedValue(new Error('locked'))
  await expect(run()).rejects.toThrow('locked')
  expect(db.rollbackTransaction).toHaveBeenCalledWith('transaction')
})

it('honors Retry-After during confirmation before making any changes', async () => {
  fetchPhoto.mockResolvedValueOnce(response(403)).mockResolvedValueOnce(response(429))
  const start = Date.now()
  await expect(run()).rejects.toThrow('rate limited')
  expect(Date.parse(job.waitUntil!)).toBeGreaterThanOrEqual(start + 1_800_000)
  expect(update).not.toHaveBeenCalled()
  expect(queue).not.toHaveBeenCalled()
})

it('halts a widespread denial before any writes', async () => {
  find.mockResolvedValue({ docs: [control, ...Array(8).fill(photo)] })
  await expect(run()).rejects.toThrow('cleanup paused')
  expect(update).not.toHaveBeenCalled()
})

it('does not clear a batch without a healthy thumbnail', async () => {
  fetchPhoto.mockReset().mockResolvedValue(response(403))
  expect(await run()).toMatchObject({ removed: 0, inconclusive: 2 })
  expect(update).not.toHaveBeenCalled()
})

it('continues after the last checked ID, leaving the lookahead for the next wake', async () => {
  const docs = Array.from({ length: 401 }, (_, i) => ({ ...control, id: String(1000 + i) }))
  find.mockResolvedValue({ docs })
  fetchPhoto.mockResolvedValue(response(200))
  expect(await run()).toMatchObject({ checked: 400 })
  expect(queue).toHaveBeenCalledWith(
    expect.objectContaining({
      input: { after: '1399' },
      queue: 'maintenance',
      meta: { scheduled: true },
    }),
  )
  find.mockResolvedValue({ docs: docs.slice(400) })
  expect(await run('1399')).toMatchObject({ checked: 1 })
  expect(find).toHaveBeenLastCalledWith(
    expect.objectContaining({
      sort: 'id',
      where: expect.objectContaining({ id: { greater_than: '1399' } }),
    }),
  )
  expect(queue).toHaveBeenCalledTimes(1)
})

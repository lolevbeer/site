// @vitest-environment node
import { BasePayload, type PayloadRequest } from 'payload'
import { afterEach, expect, it, vi } from 'vitest'
import { syncUntappdRatingsTask } from '@/src/jobs/sync-untappd-ratings'

vi.mock('@/lib/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// Run Payload's own claim/error/retry logic. Only the backing store and Untappd
// are simulated: a fresh clone on every claim rules out in-memory checkpoints.
function worker() {
  const taskSlug = 'syncUntappdRatings'
  const row = { id: 'job', taskSlug, input: {}, log: [] as unknown[], waitUntil: '', hasError: false }
  const payload = new BasePayload()
  const beers = ['good', 'transient', 'gone', 'limited', 'later'].map((id) => ({
    id, name: id, untappd: `/b/${id}/1`,
  }))
  Object.assign(payload, {
    config: { jobs: {
      tasks: [syncUntappdRatingsTask],
      processingLease: { duration: 1_200_000, safetyBuffer: 1000 },
    } },
    db: {
      name: 'mongoose',
      updateJobs: async ({ data }: { data: { log?: { $push: unknown } } }) => {
        const { log, ...fields } = data
        if (log) row.log.push(structuredClone(log.$push))
        Object.assign(row, fields)
        return [structuredClone(row)]
      },
    },
    find: async ({ where }: { where: { id?: { in: string[] } } }) => ({
      docs: beers.filter(({ id }) => !where.id || where.id.in.includes(id)),
    }),
  })
  const run = async () => {
    const result = payload.jobs.runByID({
      id: row.id, req: { payload } as PayloadRequest, overrideAccess: true, silent: true,
    })
    await vi.advanceTimersByTimeAsync(3000)
    return (await result).jobStatus?.job?.status
  }
  return { row, run }
}

it('stops on 429 and resumes just transient and unvisited beers across two durable retries', async () => {
  vi.useFakeTimers({ now: Date.parse('2027-01-01T06:00:00Z') })
  const { row, run } = worker()
  const fetch = vi.fn(async (url: string) => new Response(null, { status: url.includes('limited') ? 429 : 200 }))
    .mockResolvedValueOnce(new Response(null))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  expect(await run()).toBe('error')
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(row.waitUntil).toBe('2027-01-01T06:15:01.500Z')

  vi.setSystemTime(new Date(row.waitUntil))
  fetch.mockClear()
  expect(await run()).toBe('error')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://untappd.com/b/transient/1', 'https://untappd.com/b/limited/1',
  ])
  expect(row.waitUntil).toBe('2027-01-01T06:45:02.000Z')

  vi.setSystemTime(new Date(row.waitUntil))
  fetch.mockClear().mockImplementation(async () => new Response(null))
  expect(await run()).toBe('success')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://untappd.com/b/limited/1', 'https://untappd.com/b/later/1',
  ])
})

it('honors a longer server delay and still terminates after two retries', async () => {
  vi.useFakeTimers({ now: Date.parse('2027-01-01T06:00:00Z') })
  const { row, run } = worker()
  const fetch = vi.fn(async () => new Response(null, { status: 429, headers: { 'Retry-After': '3600' } }))
  vi.stubGlobal('fetch', fetch)
  expect(await run()).toBe('error')
  expect(row.waitUntil).toBe('2027-01-01T07:00:00.000Z')
  vi.setSystemTime(new Date(row.waitUntil))
  expect(await run()).toBe('error')
  vi.setSystemTime(new Date(row.waitUntil))
  expect(await run()).toBe('error-reached-max-retries')
  expect(row.hasError).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(3)
})

// @vitest-environment node
import { expect, it } from 'vitest'
import { classifyFailures, completeWindow } from '../../scripts/image-failure-report.mjs'

function failure(id: number) {
  return {
    client_ip: `192.0.2.${id}`,
    client_ja4_digest: 'shared',
    http_accept: '*/*',
    client_user_agent: 'Chrome/123.0.0.0',
    vercel_request_count_sum: 2,
  }
}

const cluster = [1, 2, 3, 4, 5].map(failure)

it('keeps verified bots, command-line clients and possible visitors out of repeated automation', () => {
  const rows = [
    ...cluster,
    { ...failure(6), bot_verified: 'pass', bot_category: 'search_engine_crawler' },
    { ...failure(7), bot_verified: 'pass', bot_category: 'monitor' },
    { ...failure(8), client_user_agent: 'curl/8.7.1' },
    failure(9),
    { ...failure(10), http_accept: 'image/avif,image/webp,*/*' },
    { ...failure(11), client_ja4_digest: '' },
    { ...failure(12), client_ja4_digest: 'different' },
  ]
  expect(classifyFailures(rows, new Set([failure(9).client_ip]))).toEqual({
    'Verified crawlers': 2,
    'Other verified bots': 2,
    'Command-line clients': 2,
    'Probable automation': 10,
    Unexplained: 8,
  })
})

it('requires both volume and distinct addresses after excluding page traffic', () => {
  const rows = cluster.map(row => ({
    ...row, http_accept: 'image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  }))
  expect(classifyFailures(rows, new Set())['Probable automation']).toBe(10)
  expect(classifyFailures([...rows, rows[0]], new Set([rows[4].client_ip])).Unexplained).toBe(12)
  expect(classifyFailures([...rows.slice(1), { ...rows[0], vercel_request_count_sum: 1 }], new Set()).Unexplained).toBe(9)
})

const probes = Array.from({ length: 8 }, (_, i) => ({
  ...failure(i + 1), vercel_request_count_sum: 1,
}))
const retries = probes.slice(0, 6).map(row => ({
  ...row,
  http_accept: 'image/jpeg,image/png,image/*',
  referrer_url: 'https://lolev.beer/_next/image?url=%2Fcan.webp&amp;w=2560&amp;q=75',
}))

it('groups six escaped retry pairs and two matching probes but not isolated fingerprints', () => {
  const results = classifyFailures([
    ...retries, ...probes,
    { ...probes[0], client_ja4_digest: 'isolated' },
    { ...probes[1], http_accept: 'image/*,*/*;q=0.8' },
  ], new Set())
  expect(results['Probable automation']).toBe(14)
  expect(results.Unexplained).toBe(2)
})

it('does not pool normal URLs, foreign origins, unmatched retries or page visitors', () => {
  const results = classifyFailures([
    ...probes, retries[0], retries[4], retries[5],
    { ...retries[1], referrer_url: retries[1].referrer_url.replaceAll('&amp;', '&') },
    { ...retries[2], referrer_url: retries[2].referrer_url.replace('lolev.beer', 'example.org') },
    { ...retries[3], client_ip: '192.0.2.99' },
    retries[3],
  ], new Set([probes[3].client_ip]))
  expect(results.Unexplained).toBe(5)
  expect(results['Probable automation']).toBe(10)
})

it('keeps the 24-hour window exact when Vercel rounds long queries to whole hours', () => {
  const hour = 3_600_000
  const start = 600_000
  const minutes: number[] = completeWindow((from: number, to: number) => {
    const bucket = to - from > 6 * hour ? hour : 300_000
    return { summary: [(Math.ceil(to / bucket) - Math.floor(from / bucket)) * bucket / 60_000] }
  }, start, start + 24 * hour)
  expect(minutes.reduce((total, value) => total + value, 0)).toBe(1440)
})

it('splits capped results on bucket boundaries without double counting partial intervals', () => {
  const fetch = (start: number, end: number) => ({
    summary: end - start > 300_000 ? Array(500).fill('partial') : [start],
  })
  expect(completeWindow(fetch, 0, 900_000)).toEqual([0, 300_000, 600_000])
  expect(() => completeWindow(() => ({ error: { code: 'result_too_large' } }), 0, 300_000))
    .toThrow(/too many/i)
})

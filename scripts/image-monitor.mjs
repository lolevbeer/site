import { spawnSync } from 'node:child_process'
import { bucketMs, classifyFailures, completeWindow } from './image-failure-report.mjs'

// Vercel rounds partial buckets outward. Use only closed, non-overlapping buckets.
const end = new Date(Math.floor(Date.now() / bucketMs) * bucketMs)
const start = new Date(end.getTime() - 24 * 60 * 60 * 1000)
const range = { start: start.toISOString(), end: end.toISOString() }

function query(command, args) {
  const { status, stdout, error } = spawnSync(command, args, {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (error) throw error
  const result = stdout && JSON.parse(stdout)
  if (result?.error?.code === 'result_too_large') return result
  if (result?.error) throw new Error(result.error.message)
  if (status !== 0 || !result) throw new Error(`${command} failed (${status})`)
  return result
}

function metrics(filter, dimensions) {
  return completeWindow((from, to) => query('vercel', [
    'metrics', 'vercel.request.count', '--scope', 'lolev', '--project', 'site', '--prod',
    '--since', new Date(from).toISOString(), '--until', new Date(to).toISOString(),
    '-F', 'json', '--filter', filter, '--limit', '500', '--granularity', '5m',
    ...dimensions.flatMap(name => ['--group-by', name]),
  ]), start.getTime(), end.getTime())
}

const failures = metrics("request_path eq '/_next/image' and http_status ge 400", [
  'bot_verified', 'bot_category', 'client_ip', 'client_ja4_digest', 'client_user_agent', 'http_accept',
  'referrer_url',
])
const pageTraffic = ['html', 'javascript', 'css', 'x-component']
  .map(type => `contains(content_type, '${type}')`).join(' or ')
// Addresses and browser fingerprints are used in memory only, never printed.
const pageClients = new Set(metrics(pageTraffic, ['client_ip']).map(row => row.client_ip))

console.log(`Production image monitoring: ${range.start} to ${range.end}`)
console.log('Vercel optimizer failures (HTTP requests)')
console.table(classifyFailures(failures, pageClients))

const params = new URLSearchParams({
  ...range, project: '4510655117262848', dataset: 'errors', query: 'has:image_signal',
})
for (const field of ['image_signal', 'image_source', 'count()']) params.append('field', field)
const { data } = query('sentry', ['api', `/api/0/organizations/lolevbeer/events/?${params}`])
console.log('Sentry browser reports (deduplicated, not additive with HTTP requests)')
if (data.length) console.table(data)
else console.log('No browser reports received in this window.')

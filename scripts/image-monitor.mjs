import { execFileSync } from 'node:child_process'

const end = new Date()
const start = new Date(end.getTime() - 24 * 60 * 60 * 1000)
const range = { start: start.toISOString(), end: end.toISOString() }

function query(command, args) {
  const result = JSON.parse(execFileSync(command, args, { encoding: 'utf8' }))
  if (result.error) throw new Error(result.error.message)
  return result
}

function edgeFailures(filter) {
  const { summary } = query('vercel', [
    'metrics', 'vercel.request.count', '--scope', 'lolev', '--project', 'site', '--prod',
    '--since', range.start, '--until', range.end, '-F', 'json',
    '--filter', `request_path eq '/_next/image' and http_status ge 400${filter}`,
    '--group-by', 'bot_verified', '--group-by', 'bot_category', '--limit', '100',
  ])
  return summary
}

function count(rows) {
  return rows.reduce((total, row) => total + row.vercel_request_count_sum, 0)
}

const all = edgeFailures('')
const verified = all.filter(row => row.bot_verified === 'pass')
const crawlers = verified.filter(row => row.bot_category.endsWith('crawler'))
// Observed on Origen II and Parabellum. A cloud provider or Chrome alone isn't evidence.
const suspected = edgeFailures(
  " and asn_name eq 'HUAWEI CLOUDS' and client_user_agent eq 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'",
).filter(row => row.bot_verified !== 'pass')

console.log(`Production image monitoring: ${range.start} to ${range.end}`)
console.log('Vercel optimizer failures (HTTP requests)')
console.table({
  'Verified crawlers': count(crawlers),
  'Other verified bots': count(verified) - count(crawlers),
  'Suspected automation': count(suspected),
  'Unclassified': count(all) - count(verified) - count(suspected),
})

const params = new URLSearchParams({
  ...range, project: '4510655117262848', dataset: 'errors', query: 'has:image_signal',
})
for (const field of ['image_signal', 'image_source', 'count()']) params.append('field', field)
const { data } = query('sentry', ['api', `/api/0/organizations/lolevbeer/events/?${params}`])
console.log('Sentry browser reports (deduplicated, not additive with HTTP requests)')
if (data.length) console.table(data)
else console.log('No browser reports received in this window.')

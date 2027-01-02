// Only treat absent page traffic as supporting evidence. Cached pages, shared
// addresses and privacy tools make it unsuitable as a classifier on its own.
function pattern(row, pageClients) {
  const { client_ip: ip, client_ja4_digest: fingerprint, http_accept: accept } = row
  if (!ip || !fingerprint || pageClients.has(ip)) return null
  const generic = accept === '' || accept === '*/*'
  const unusualImage = accept === 'image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' &&
    /Chrome\/[1-9]\d{2,}\./.test(row.client_user_agent)
  return generic || unusualImage ? `${fingerprint}:${accept}` : null
}

export function classifyFailures(failures, pageClients) {
  const totals = {
    'Verified crawlers': 0,
    'Other verified bots': 0,
    'Command-line clients': 0,
    'Probable automation': 0,
    'Unexplained': 0,
  }
  const patterns = new Map()
  for (const row of failures) {
    const count = row.vercel_request_count_sum
    if (row.bot_verified === 'pass') {
      const crawler = row.bot_category?.endsWith('crawler')
      totals[crawler ? 'Verified crawlers' : 'Other verified bots'] += count
      continue
    }
    if (/^(curl|wget)\//i.test(row.client_user_agent)) {
      totals['Command-line clients'] += count
      continue
    }
    const key = pattern(row, pageClients)
    if (!key) {
      totals.Unexplained += count
      continue
    }
    const group = patterns.get(key) ?? { addresses: new Set(), count: 0 }
    group.addresses.add(row.client_ip)
    group.count += count
    patterns.set(key, group)
  }
  for (const { addresses, count } of patterns.values()) {
    const repeated = addresses.size >= 5 && count >= 10
    totals[repeated ? 'Probable automation' : 'Unexplained'] += count
  }
  return totals
}

export const bucketMs = 5 * 60_000

// Vercel caps grouped summaries. A truncated page list could make browsers look
// like automation, so split the window or fail rather than infer missing traffic.
export function completeWindow(fetchRows, start, end) {
  // Longer queries can silently switch to hourly buckets even with -g 5m.
  if (end - start <= 6 * 60 * 60_000) {
    const { summary, error } = fetchRows(start, end)
    if (error && error.code !== 'result_too_large') throw new Error(error.message)
    if (!error && summary.length < 500) return summary
  }
  if (end - start <= bucketMs) throw new Error('Too many image monitoring groups in five minutes')
  const middle = start + Math.floor((end - start) / (2 * bucketMs)) * bucketMs
  return [...completeWindow(fetchRows, start, middle), ...completeWindow(fetchRows, middle, end)]
}

import { describe, expect, it } from 'vitest'
import { jobStatus } from '@/src/admin/background-jobs'

const now = Date.parse('2026-12-01T12:00:00Z')
const future = '2026-12-01T12:05:00Z'

describe('Background Jobs status', () => {
  it('does not call an expired worker lease a running job', () => {
    expect(jobStatus({ processingUntil: new Date(now).toISOString() }, now)).toBe('Queued')
    expect(jobStatus({ processingUntil: future }, now)).toBe('Running')
  })

  it('distinguishes waiting for a retry from terminal failure and cancellation', () => {
    const retry = { waitUntil: future, error: { message: 'Rate limited' } }
    expect(jobStatus(retry, now)).toBe('Scheduled')
    expect(jobStatus({ ...retry, hasError: true }, now)).toBe('Failed')
    expect(jobStatus({ ...retry, hasError: true, error: { cancelled: true } }, now)).toBe(
      'Cancelled',
    )
    expect(jobStatus({ ...retry, completedAt: new Date(now).toISOString() }, now)).toBe('Completed')
  })
})

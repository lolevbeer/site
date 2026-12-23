/**
 * Outside development, logger.error must hand Sentry the error it was given.
 * Reporting a fresh Error instead points every stack trace at the logger and
 * groups unrelated failures together.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }))
vi.mock('@/lib/utils/report-error', () => ({ captureException, captureMessage: vi.fn() }))

import { logger } from '@/lib/utils/logger'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  captureException.mockReset()
})

it('reports the original error, and keeps the log message as context', () => {
  const original = new TypeError('fetch failed')
  logger.error('Error fetching menu', original, { menu: 'l-draft' })

  expect(captureException).toHaveBeenCalledTimes(1)
  const [reported, hint] = captureException.mock.calls[0]
  expect(reported).toBe(original)
  expect(hint.extra).toMatchObject({ logMessage: 'Error fetching menu', menu: 'l-draft' })
})

it('reports an error passed in the context', () => {
  const original = new Error('nested')
  logger.error('Sync failed', undefined, { error: original })
  expect(captureException.mock.calls[0][0]).toBe(original)
})

it('wraps the log message when the thrown value is not an Error', () => {
  logger.error('Sync failed', 'timeout')
  const [reported, hint] = captureException.mock.calls[0]
  expect(reported).toEqual(new Error('Sync failed'))
  expect(hint.extra).toMatchObject({ error: 'timeout' })
})

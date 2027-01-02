/** The starting booking rates exactly as the seed migration writes them, for quote tests. */
import { vi } from 'vitest'
import type { BookingRate } from '@/src/payload-types'
import { up } from '@/src/migrations/20270101_120000_seed_booking_rates'

export const LAWRENCEVILLE = 'loc-lawrenceville'
export const ZELIENOPLE = 'loc-zelienople'

/** Run the seed migration against a fake Payload. `existing` is what the global already holds. */
export async function runSeed(
  existing: Partial<BookingRate> = {},
  locations = [
    { id: LAWRENCEVILLE, slug: 'lawrenceville' },
    { id: ZELIENOPLE, slug: 'zelienople' },
  ],
) {
  const updateGlobal = vi.fn(async (_args: { slug: string; data: BookingRate }) => ({}))
  const payload = {
    findGlobal: async () => existing,
    find: async () => ({ docs: locations }),
    updateGlobal,
  }
  await up({ payload, req: {} } as unknown as Parameters<typeof up>[0])
  return updateGlobal
}

export async function seededRates(): Promise<BookingRate> {
  const updateGlobal = await runSeed()
  return structuredClone(updateGlobal.mock.calls[0][0].data)
}

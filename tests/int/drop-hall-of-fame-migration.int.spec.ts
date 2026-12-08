/**
 * Drop-Hall-of-Fame migration: `up` unsets the review flag, drops only that
 * flag's index, and unsets the site-seo group. Mongo is faked with spies.
 */
import { describe, expect, it, vi } from 'vitest'
import { up } from '@/src/migrations/20261207_230000_drop_hall_of_fame'

describe('drop hall of fame migration', () => {
  it('unsets the flag and SEO group and drops only the flag index', async () => {
    const reviews = {
      updateMany: vi.fn(),
      indexes: vi.fn(async () => [
        { name: '_id_', key: { _id: 1 } },
        { name: 'approved_1', key: { approved: 1 } },
        { name: 'hallOfFame_1', key: { hallOfFame: 1 } },
      ]),
      dropIndex: vi.fn(),
    }
    const globals = { updateOne: vi.fn() }
    const payload = {
      db: {
        collections: { 'beer-reviews': { collection: reviews } },
        globals: { collection: globals },
      },
    }

    await up({ payload } as unknown as Parameters<typeof up>[0])

    expect(reviews.updateMany).toHaveBeenCalledWith(
      { hallOfFame: { $exists: true } },
      { $unset: { hallOfFame: '' } },
    )
    expect(reviews.dropIndex.mock.calls).toEqual([['hallOfFame_1']])
    expect(globals.updateOne).toHaveBeenCalledWith(
      { globalType: 'site-seo', 'pages.hallOfFame': { $exists: true } },
      { $unset: { 'pages.hallOfFame': '' } },
    )
  })
})

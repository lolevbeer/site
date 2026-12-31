import { expect, it, vi } from 'vitest'
import { up } from '@/src/migrations/20261231_120000_drop_embedded_reviews'

it('leaves both copies intact until the current beer and its latest draft have normalized reviews', async () => {
  const published = { url: 'https://untappd.com/c/1', text: 'Good' }
  const draft = { url: 'https://untappd.com/c/2', text: 'Great' }
  const beers = {
    find: () => [{ _id: 'b1', positiveReviews: [published] }],
    updateMany: vi.fn(),
  }
  const versions = {
    find: () => [{ parent: 'b1', version: { positiveReviews: [draft] } }],
    updateMany: vi.fn(),
  }
  const docs = [{ sourceUrl: published.url, approved: false }]
  const args = {
    payload: {
      db: {
        collections: { beers: { collection: beers } },
        versions: { beers: { collection: versions } },
      },
      find: async () => ({ docs }),
    },
    req: { context: {} },
  } as never

  await expect(up(args)).rejects.toThrow('b1')
  expect(beers.updateMany).not.toHaveBeenCalled()
  expect(versions.updateMany).not.toHaveBeenCalled()

  docs.push({ sourceUrl: draft.url, approved: true })
  await up(args)
  expect(beers.updateMany).toHaveBeenCalledWith(expect.anything(), {
    $unset: { positiveReviews: '' },
  })
  expect(versions.updateMany).toHaveBeenCalledWith(expect.anything(), {
    $unset: { 'version.positiveReviews': '' },
  })
})

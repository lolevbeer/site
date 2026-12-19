/**
 * Approving or rejecting a beer-reviews document must invalidate the ISR
 * beer page (`/beer/[slug]`), not just the beers list.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload, PayloadRequest } from 'payload'

const revalidatePath = vi.fn()
const revalidateTag = vi.fn()
vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
}))
vi.mock('@/lib/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { revalidateBeerPageForReview } from '@/src/utils/revalidate-beer-page'
import { BeerReviews } from '@/src/collections/BeerReviews'

const req = { context: {} } as unknown as PayloadRequest

describe('revalidateBeerPageForReview', () => {
  beforeEach(() => {
    revalidatePath.mockReset()
    revalidateTag.mockReset()
  })

  it('uses a populated beer slug without another query', async () => {
    const findByID = vi.fn()
    await revalidateBeerPageForReview(
      { findByID } as unknown as Payload,
      { id: 'beer-1', slug: 'akko' },
      req,
    )

    expect(findByID).not.toHaveBeenCalled()
    expect(revalidateTag.mock.calls).toEqual([['reviews-akko', { expire: 0 }]])
    expect(revalidatePath).toHaveBeenCalledWith('/beer/akko')
  })

  it('looks up the slug when the review only stores a beer id', async () => {
    const findByID = vi.fn(async () => ({ slug: 'akko' }))
    await revalidateBeerPageForReview({ findByID } as unknown as Payload, 'beer-1', req)

    // System read inside the review's save: sees drafts, joins the transaction.
    expect(findByID).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'beers', id: 'beer-1', overrideAccess: true, req }),
    )
    expect(revalidatePath).toHaveBeenCalledWith('/beer/akko')
  })

  it('refreshes both detail pages when an approved review moves between beers', async () => {
    const save = BeerReviews.hooks!.afterChange![0]
    await save({
      context: {},
      req,
      previousDoc: { beer: { id: 'a', slug: 'akko' } },
      doc: { beer: { id: 'b', slug: 'edo' } },
    } as never)
    expect(revalidatePath.mock.calls).toEqual([['/beer/akko'], ['/beer/edo']])
    expect(revalidateTag.mock.calls).toEqual([
      ['reviews-akko', { expire: 0 }],
      ['reviews-edo', { expire: 0 }],
    ])
  })

  it('does not throw when the related beer is missing', async () => {
    const findByID = vi.fn(async () => {
      throw new Error('not found')
    })
    await expect(
      revalidateBeerPageForReview({ findByID } as unknown as Payload, 'missing', req),
    ).resolves.toBeUndefined()
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(revalidateTag.mock.calls).toEqual([['beer-reviews', { expire: 0 }]])
  })
})

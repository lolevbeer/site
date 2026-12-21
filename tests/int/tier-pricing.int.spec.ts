import type { PayloadRequest } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PricingTiers } from '@/src/collections/PricingTiers'
import { applyTierPrices, previewTierPrices } from '@/src/endpoints/tier-pricing'
import { revalidateForCollection } from '@/src/plugins/revalidation-plugin'
import { publishKioskInvalidate } from '@/lib/ably/publish'

vi.mock('@/src/plugins/revalidation-plugin', () => ({ revalidateForCollection: vi.fn() }))
vi.mock('@/lib/ably/publish', () => ({ publishKioskInvalidate: vi.fn() }))

const tier = { id: 't', upc: '860009737617', draftPrice: 8, fourPack: 19, updatedAt: 'tier-v1' }
const beer = {
  id: 'a',
  name: 'A',
  upc: '8-60009 73761-7',
  draftPrice: 7,
  fourPack: 17,
  _status: 'published',
  updatedAt: 'beer-v1',
  overrideTierPricing: false,
}
const draft = { ...beer, id: 'b', name: 'B', _status: 'draft', updatedAt: 'draft-v1' }
const selection = {
  tierUpdatedAt: tier.updatedAt,
  beers: [{ id: beer.id, updatedAt: beer.updatedAt }],
}

function request(docs = [beer], body: unknown = selection, role: string | null = 'beer-manager') {
  const db = {
    beginTransaction: vi.fn(async () => 'tx'),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  }
  const payload = {
    db,
    findByID: vi.fn(async () => tier),
    find: vi.fn(async () => ({ docs })),
    update: vi.fn(),
  }
  const req = {
    routeParams: { id: tier.id },
    user: role && { id: 'me', roles: [role] },
    json: async () => body,
    payload,
    context: {},
  } as unknown as PayloadRequest
  return { req, payload, db }
}

beforeEach(() => vi.clearAllMocks())

describe('pricing access', () => {
  it.each([null, 'bartender', 'lead-bartender', 'event-manager'])(
    'denies %s, including previews and history',
    async (role) => {
      const { req, payload } = request([beer], selection, role)
      for (const action of ['create', 'read', 'readVersions', 'update', 'delete'] as const) {
        expect(await PricingTiers.access![action]!({ req, slug: 'pricing-tiers' })).toBe(false)
      }
      await expect(previewTierPrices(req)).rejects.toMatchObject({ status: 403 })
      await expect(applyTierPrices(req)).rejects.toMatchObject({ status: 403 })
      expect(payload.find).not.toHaveBeenCalled()
      expect(payload.update).not.toHaveBeenCalled()
    },
  )

  it.each(['admin', 'beer-manager'])(
    'allows %s to edit prices and inspect versions',
    async (role) => {
      const { req } = request([beer], selection, role)
      for (const action of ['create', 'read', 'readVersions', 'update'] as const) {
        expect(await PricingTiers.access![action]!({ req, slug: 'pricing-tiers' })).toBe(true)
      }
      expect(await PricingTiers.access!.delete!({ req, slug: 'pricing-tiers' })).toBe(
        role === 'admin',
      )
    },
  )
})

describe('applying tier prices', () => {
  it('previews formatted UPCs, draft status and exceptions without changing any prices', async () => {
    const { req, payload } = request([
      beer,
      draft,
      { ...beer, id: 'custom', overrideTierPricing: true },
      { ...beer, id: 'same', draftPrice: 8, fourPack: 19 },
      { ...beer, id: 'other', upc: '850051366040' },
    ])
    const result = await (await previewTierPrices(req)).json()
    expect(result.tier).toMatchObject({ draftPrice: 8, fourPack: 19 })
    expect(result.beers).toMatchObject([
      { id: 'a', draft: false, fourPack: 17, skip: null },
      { id: 'b', draft: true, skip: null },
      { id: 'custom', skip: 'Custom prices' },
      { id: 'same', skip: 'Already priced' },
    ])
    expect(payload.find).toHaveBeenCalledWith(
      expect.objectContaining({ draft: true, overrideAccess: false, req }),
    )
    expect(payload.update).not.toHaveBeenCalled()
  })

  it('reads the saved tier as the editor, ignores submitted prices and only writes beer prices', async () => {
    const { req, payload, db } = request([beer], { ...selection, draftPrice: 1, fourPack: 1 })
    expect(await (await applyTierPrices(req)).json()).toEqual({ updated: 1 })
    expect(payload.findByID).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'pricing-tiers', id: 't', overrideAccess: false, req }),
    )
    expect(payload.update).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: 'a',
        collection: 'beers',
        draft: false,
        data: { draftPrice: 8, fourPack: 19 },
        req,
        overrideAccess: false,
        overrideLock: false,
      }),
    )
    expect(db.commitTransaction).toHaveBeenCalledWith('tx')
    expect(revalidateForCollection).toHaveBeenCalledWith('beers')
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu' })
  })

  it('updates a pending draft as a draft, without touching the live board', async () => {
    const { req, payload } = request([draft], { ...selection, beers: [draft] })
    await applyTierPrices(req)
    expect(payload.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'b', draft: true }))
    expect(revalidateForCollection).not.toHaveBeenCalled()
    expect(publishKioskInvalidate).not.toHaveBeenCalled()
  })

  it.each([
    ['changed tier', [beer], { ...selection, tierUpdatedAt: 'old' }],
    ['changed beer', [{ ...beer, updatedAt: 'new' }], selection],
    ['new override', [{ ...beer, overrideTierPricing: true }], selection],
    ['different UPC', [{ ...beer, upc: '850051366040' }], selection],
    ['already priced', [{ ...beer, draftPrice: 8, fourPack: 19 }], selection],
    ['missing beer', [], selection],
    ['unselected ID', [draft], selection],
    ['duplicate ID', [beer], { ...selection, beers: [beer, beer] }],
    [
      'stale second beer',
      [beer, { ...draft, updatedAt: 'new' }],
      { ...selection, beers: [beer, draft] },
    ],
  ] as const)('rejects the whole selection for a %s before writing', async (_name, docs, body) => {
    const { req, payload, db } = request([...docs], body)
    await expect(applyTierPrices(req)).rejects.toMatchObject({ status: 409 })
    expect(payload.update).not.toHaveBeenCalled()
    expect(db.rollbackTransaction).toHaveBeenCalledWith('tx')
  })

  it.each([null, {}, { ...selection, beers: [] }, { ...selection, beers: [{ id: beer.id }] }])(
    'rejects incomplete confirmations: %j',
    async (body) => {
      const { req, payload } = request([beer], body)
      await expect(applyTierPrices(req)).rejects.toMatchObject({ status: 400 })
      expect(payload.update).not.toHaveBeenCalled()
    },
  )

  it('rolls back earlier updates if another editor has locked a selected beer', async () => {
    const { req, payload, db } = request([beer, draft], { ...selection, beers: [beer, draft] })
    payload.update.mockResolvedValueOnce(beer).mockRejectedValueOnce(new Error('Locked'))
    await expect(applyTierPrices(req)).rejects.toThrow('Locked')
    expect(db.rollbackTransaction).toHaveBeenCalledWith('tx')
    expect(db.commitTransaction).not.toHaveBeenCalled()
    expect(revalidateForCollection).not.toHaveBeenCalled()
    expect(publishKioskInvalidate).not.toHaveBeenCalled()
  })
})

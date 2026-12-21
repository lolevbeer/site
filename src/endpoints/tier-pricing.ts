import {
  APIError,
  commitTransaction,
  initTransaction,
  killTransaction,
  type PayloadRequest,
} from 'payload'
import { publishKioskInvalidate } from '@/lib/ably/publish'
import { normalizeUpc } from '@/lib/beers/tiers'
import { beerManagerAccess } from '@/src/access/roles'
import { revalidateForCollection } from '@/src/plugins/revalidation-plugin'

function tierID(req: PayloadRequest) {
  if (beerManagerAccess({ req, slug: 'pricing-tiers' }) !== true)
    throw new APIError('Forbidden', 403)
  const id = req.routeParams?.id
  if (typeof id !== 'string') throw new APIError('Missing pricing tier.', 400)
  return id
}

async function pricePreview(req: PayloadRequest, id: string, selectedIDs?: string[]) {
  const tier = await req.payload.findByID({
    collection: 'pricing-tiers',
    id,
    select: { upc: true, draftPrice: true, fourPack: true, updatedAt: true },
    depth: 0,
    overrideAccess: false,
    req,
  })
  // A published beer may have newer, unpublished changes. Read and update that same revision.
  const { docs } = await req.payload.find({
    collection: 'beers',
    draft: true,
    depth: 0,
    joins: false,
    pagination: false,
    sort: 'name',
    where: selectedIDs ? { id: { in: selectedIDs } } : { upc: { exists: true } },
    select: {
      name: true,
      upc: true,
      draftPrice: true,
      fourPack: true,
      overrideTierPricing: true,
      updatedAt: true,
      _status: true,
    },
    overrideAccess: false,
    req,
  })
  // Existing beer UPCs can include spaces or hyphens, unlike the tier's canonical UPC.
  const beers = docs
    .filter((beer) => normalizeUpc(beer.upc) === tier.upc)
    .map((beer) => ({
      id: beer.id,
      name: beer.name,
      draft: beer._status !== 'published',
      draftPrice: beer.draftPrice,
      fourPack: beer.fourPack,
      updatedAt: beer.updatedAt,
      skip: beer.overrideTierPricing
        ? 'Custom prices'
        : beer.draftPrice === tier.draftPrice && beer.fourPack === tier.fourPack
          ? 'Already priced'
          : null,
    }))
  return { tier, beers }
}

export type TierPreview = Awaited<ReturnType<typeof pricePreview>>

export async function previewTierPrices(req: PayloadRequest) {
  return Response.json(await pricePreview(req, tierID(req)), {
    headers: { 'Cache-Control': 'no-store' },
  })
}

type Selection = { tierUpdatedAt: string; beers: { id: string; updatedAt: string }[] }

async function readSelection(req: PayloadRequest): Promise<Selection> {
  const data = await req.json?.().catch(() => null)
  if (
    typeof data?.tierUpdatedAt !== 'string' ||
    !Array.isArray(data.beers) ||
    !data.beers.length ||
    !data.beers.every(
      (beer: Selection['beers'][number]) =>
        typeof beer?.id === 'string' && typeof beer.updatedAt === 'string',
    )
  ) {
    throw new APIError('Select beers from a price preview first.', 400)
  }
  return data
}

export async function applyTierPrices(req: PayloadRequest) {
  const id = tierID(req)
  const selection = await readSelection(req)
  const revisions = new Map(selection.beers.map((beer) => [beer.id, beer.updatedAt]))
  const ownsTransaction = await initTransaction(req)
  if (!ownsTransaction) throw new APIError('A transaction is required to update tier prices.', 503)
  let published = false
  try {
    // Never accept prices, UPC matches or eligibility flags from the client. Check the entire
    // selection before the first write; a conflict or document lock aborts the whole batch.
    const { tier, beers } = await pricePreview(req, id, [...revisions.keys()])
    if (
      tier.updatedAt !== selection.tierUpdatedAt ||
      beers.length !== selection.beers.length ||
      beers.some((beer) => beer.skip || revisions.get(beer.id) !== beer.updatedAt)
    ) {
      throw new APIError('The tier or a selected beer changed. Preview prices again.', 409)
    }
    for (const beer of beers) {
      await req.payload.update({
        collection: 'beers',
        id: beer.id,
        draft: beer.draft,
        data: { draftPrice: tier.draftPrice, fourPack: tier.fourPack },
        depth: 0,
        overrideAccess: false,
        overrideLock: false,
        context: { skipRevalidate: true },
        req,
      })
      if (!beer.draft) published = true
    }
    await commitTransaction(req)
  } catch (error) {
    await killTransaction(req)
    throw error
  }
  if (published) {
    revalidateForCollection('beers')
    void publishKioskInvalidate({ kind: 'menu' })
  }
  return Response.json({ updated: selection.beers.length })
}

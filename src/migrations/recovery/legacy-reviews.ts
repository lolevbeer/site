import type { Payload, PayloadRequest } from 'payload'
import type { LegacyUntappdReview } from '@/src/utils/beer-reviews'

// The field no longer exists in Payload's schema. Read the current beer and
// latest draft only: older revisions can contain deliberately deleted reviews.
export async function* legacyReviews(payload: Payload, includeDrafts = true) {
  const beers = payload.db.collections.beers.collection
  for await (const beer of beers.find(
    { 'positiveReviews.0': { $exists: true } },
    { projection: { positiveReviews: 1 } },
  )) {
    yield { id: String(beer._id), reviews: beer.positiveReviews as LegacyUntappdReview[] }
  }
  if (!includeDrafts) return

  const versions = payload.db.versions.beers.collection
  for await (const draft of versions.find(
    { latest: true, 'version._status': 'draft', 'version.positiveReviews.0': { $exists: true } },
    { projection: { parent: 1, 'version.positiveReviews': 1 } },
  )) {
    yield {
      id: String(draft.parent),
      reviews: draft.version.positiveReviews as LegacyUntappdReview[],
    }
  }
}

export async function missingReviewUrls(payload: Payload, req?: PayloadRequest) {
  const missing = new Map<string, Set<string>>()
  for await (const { id, reviews } of legacyReviews(payload)) {
    const normalized = await payload.find({
      collection: 'beer-reviews',
      where: { beer: { equals: id } },
      select: { sourceUrl: true },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const urls = new Set(normalized.docs.map((review) => review.sourceUrl))
    for (const { url, text } of reviews) {
      if (!url || !text || urls.has(url)) continue
      if (!missing.has(id)) missing.set(id, new Set())
      missing.get(id)!.add(url)
    }
  }
  return missing
}

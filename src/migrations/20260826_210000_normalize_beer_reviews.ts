import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'
import { ObjectId } from 'mongodb'
import { reviewToLegacy, syncBeerReviews, type LegacyUntappdReview } from '@/src/utils/beer-reviews'
import { legacyReviews } from './recovery/legacy-reviews'
import { relationshipId } from '@/src/utils/relationship-id'

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  for await (const { id, reviews } of legacyReviews(payload, false)) {
    await syncBeerReviews({ beerId: id, payload, req, reviews, refreshExisting: true })
  }
}

export async function down({ payload, req }: MigrateDownArgs): Promise<void> {
  const reviews = await payload.find({
    collection: 'beer-reviews',
    depth: 0,
    limit: 10_000,
    overrideAccess: true,
    req,
  })
  const reviewsByBeer = new Map<string, LegacyUntappdReview[]>()

  for (const review of reviews.docs) {
    const beerId = relationshipId(review.beer)
    const legacy = reviewsByBeer.get(beerId) || []
    legacy.push(reviewToLegacy(review))
    reviewsByBeer.set(beerId, legacy)
  }

  for (const [beerId, legacyReviews] of reviewsByBeer) {
    await payload.db.collections.beers.collection.updateOne(
      { _id: new ObjectId(beerId) },
      { $set: { positiveReviews: legacyReviews } },
    )
  }
  await payload.delete({
    collection: 'beer-reviews',
    where: { id: { exists: true } },
    context: { skipRevalidate: true },
    overrideAccess: true,
    req,
  })
}

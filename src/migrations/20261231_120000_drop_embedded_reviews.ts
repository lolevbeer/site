import type { MigrateUpArgs } from '@payloadcms/db-mongodb'
import { missingReviewUrls } from './recovery/legacy-reviews'

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  // Never re-publish a missing URL automatically: it may have been moderated.
  const missing = await missingReviewUrls(payload, req)
  if (missing.size) {
    throw new Error(
      `Missing normalized reviews for beers: ${[...missing.keys()].join(', ')}. Run scripts/check-legacy-reviews.ts before retrying.`,
    )
  }

  await payload.db.collections.beers.collection.updateMany(
    { positiveReviews: { $exists: true } },
    { $unset: { positiveReviews: '' } },
  )
  await payload.db.versions.beers.collection.updateMany(
    { 'version.positiveReviews': { $exists: true } },
    { $unset: { 'version.positiveReviews': '' } },
  )
}

export async function down(): Promise<void> {
  // Both deployments display normalized reviews. Rebuilding historical copies
  // from today's moderation decisions would falsify the revision history.
}

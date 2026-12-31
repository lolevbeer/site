/**
 * Backfills `beer-reviews` docs for beers that still carry legacy
 * `positiveReviews` JSON but have none. 20260826_210000 normalized every beer,
 * but a later save whose afterChange sync failed (Beers.ts logs and swallows
 * sync errors) left some beers with legacy reviews only, and re-saving never
 * retries because the sync only runs when `positiveReviews` changes. The beer
 * page's legacy fallback is being removed, so these beers must have docs first.
 *
 * Safe to re-run: beers that already have any review doc are skipped, and
 * syncBeerReviews itself upserts by source URL.
 */
import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'
import { syncBeerReviews } from '@/src/utils/beer-reviews'
import { legacyReviews } from './recovery/legacy-reviews'

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  let backfilled = 0
  for await (const { id, reviews } of legacyReviews(payload)) {
    const { totalDocs } = await payload.count({
      collection: 'beer-reviews',
      where: { beer: { equals: id } },
      overrideAccess: true,
      req,
    })
    if (totalDocs > 0) continue

    await syncBeerReviews({ beerId: id, payload, req, reviews, refreshExisting: true })
    backfilled++
  }

  payload.logger.info(`Backfilled beer-reviews for ${backfilled} beer(s) with legacy reviews only`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // No-op: deleting the backfilled review docs would also discard any
  // moderation (approve/hide) managers applied since, and the legacy JSON this
  // migration read from is left untouched, so there is nothing to restore.
}

/** Complete interrupted backfills by replaying idempotent URL upserts. Existing moderation is preserved. */
import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-mongodb'
import { syncBeerReviews } from '@/src/utils/beer-reviews'
import { legacyReviews } from './recovery/legacy-reviews'

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  let backfilled = 0
  for await (const { id, reviews } of legacyReviews(payload)) {
    await syncBeerReviews({ beerId: id, payload, req, reviews, refreshExisting: true })
    backfilled++
  }

  payload.logger.info(`Backfilled beer-reviews for ${backfilled} beer(s) with legacy reviews`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // No-op: deleting the backfilled review docs would also discard any
  // moderation (approve/hide) managers applied since, and the legacy JSON this
  // migration read from is left untouched, so there is nothing to restore.
}

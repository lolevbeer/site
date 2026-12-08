/**
 * Drops what the removed Hall of Fame page left in Mongo: the `hallOfFame`
 * flag on every beer review, that flag's index, and the Hall of Fame group in
 * the site-seo global. Nothing reads any of them any more.
 */
import type { MigrateUpArgs } from '@payloadcms/db-mongodb'

export async function up({ payload }: MigrateUpArgs): Promise<void> {
  // No `session`: migrations run untransacted here (see 20260826_212000), and
  // $unset is idempotent, so a retry is harmless.
  const reviews = payload.db.collections['beer-reviews'].collection

  await reviews.updateMany({ hallOfFame: { $exists: true } }, { $unset: { hallOfFame: '' } })

  for (const index of await reviews.indexes()) {
    const keys = Object.keys(index.key)
    if (index.name && keys.length === 1 && keys[0] === 'hallOfFame') {
      await reviews.dropIndex(index.name)
    }
  }

  await payload.db.globals.collection.updateOne(
    { globalType: 'site-seo', 'pages.hallOfFame': { $exists: true } },
    { $unset: { 'pages.hallOfFame': '' } },
  )
}

export async function down(): Promise<void> {
  // No-op: no review was ever flagged, and the page that read the flag is deleted.
}

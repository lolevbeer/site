/**
 * Recovery evidence for each production migration, in registry order.
 *
 * Lives in a subdirectory because `payload migrate` loads every `.ts`/`.js`
 * sibling of `src/migrations/index.ts` (except index itself) and calls `up()`.
 * A sibling `recovery.ts` is treated as a migration named `recovery`.
 */
export type MigrationRecoveryMode = 'down' | 'roll-forward' | 'restore'

export interface MigrationRecovery {
  name: string
  compatibility: string
  retry: string
  mode: MigrationRecoveryMode
  verify: string
}

export const migrationRecovery: readonly MigrationRecovery[] = [
  {
    name: '20260826_210000_normalize_beer_reviews',
    compatibility:
      'The deployed app continues reading embedded reviews while normalized review documents are added.',
    retry:
      'Rerun only as a roll-forward: review upserts are keyed by source URL, and the immutable down migration is not production recovery.',
    mode: 'roll-forward',
    verify:
      'Expected count is distinct legacy reviews with both URL and text; each URL must retain its source beer association, and skipped or cross-beer URL keys must be enumerated.',
  },
  {
    name: '20260826_211000_normalize_recurring_food',
    compatibility:
      'The legacy recurring-food global remains readable while normalized schedules and exclusions are created.',
    retry:
      'Before retrying, record normalized schedule and exclusion counts at or below 10,000 and investigate duplicate keys; otherwise use a reviewed roll-forward.',
    mode: 'roll-forward',
    verify:
      'For populated schedule slots and valid exclusion dates, matched normalized counts must equal distinct legacy keys; enumerate skipped keys and confirm normalizedAt is set.',
  },
  {
    name: '20260826_212000_add_payload_jobs_indexes',
    compatibility:
      'The migration adds indexes only and does not change the payload-jobs document contract.',
    retry:
      'Inspect both named indexes first; retry is safe only when each target is absent or already has its exact required key and options.',
    mode: 'roll-forward',
    verify:
      'Read-only inspect payload_jobs_runnable (queue, processing, hasError, completedAt, waitUntil, createdAt) and payload_jobs_schedule_dedupe (taskSlug, queue, completedAt, createdAt), both with name-only options; observe the next scheduled maintenance run.',
  },
  {
    name: '20260827_120000_drop_menu_lines_last_cleaned',
    compatibility:
      'The removed menu values are dead duplicates not read by the current or previously deployed application.',
    retry: 'MongoDB unset operations are idempotent across menu documents and versions.',
    mode: 'roll-forward',
    verify: 'Confirm menu copies are absent and location cleaning data remains authoritative.',
  },
  {
    name: '20260829_120000_scope_recurring_food_by_year',
    compatibility:
      'Legacy schedules are preserved as 2026 records and remain readable while year scoping is introduced.',
    retry:
      'Quiesce schedule writes before retrying: a partial run may have dropped the legacy slot index without creating the year index, leaving no unique guard until the retry completes.',
    mode: 'roll-forward',
    verify:
      'Confirm no duplicate location/year/day/occurrence slots exist, confirm the year-scoped unique index, and inspect the rendered 2026 food schedules.',
  },
  {
    name: '20260830_100000_drop_google_sheets_fields',
    compatibility:
      'A failed build leaves the prior deployment live, where its Google Sheets sync endpoint reads these fields: location imports become not configured and menus use only the environment fallback.',
    retry:
      'The unsets are idempotent, but a failed build requires an immediate compatible roll-forward or Atlas restore rather than leaving the prior sync endpoint degraded.',
    mode: 'restore',
    verify:
      'Confirm the fields are absent; after a failed build, choose Atlas restore or immediate compatible roll-forward before the live prior deployment continues serving degraded sync.',
  },
  {
    name: '20260830_143000_drop_legacy_recurring_food_slot_index',
    compatibility:
      'The removed yearless index conflicts with the current year-scoped schema and is not required by deployed reads.',
    retry:
      'The migration scans indexes and drops only a matching legacy key, so an absent index is a safe no-op.',
    mode: 'roll-forward',
    verify:
      'Confirm the yearless slot index is absent and the year-scoped uniqueness index remains.',
  },
  {
    name: '20260926_190000_backfill_missing_beer_reviews',
    compatibility:
      'Only adds beer-reviews documents for beers that have none; the previously deployed app still falls back to embedded legacy reviews, so both versions render the same reviews.',
    retry:
      'An interrupted beer is skipped by this historical migration. Roll forward through 20261005_090000_complete_beer_review_backfill to complete every URL; do not rely on rerunning this migration.',
    mode: 'roll-forward',
    verify:
      'Run scripts/check-legacy-reviews.ts: every valid legacy URL must have a normalized document; partial backfills count as missing.',
  },
  {
    name: '20260927_020000_payload_jobs_runnable_processing_until',
    compatibility:
      "Index-only: rebuilds payload_jobs_runnable on processingUntil (completedAt moved second) and drops Payload 3's processing_1; either index only changes claim speed. App rollback: Payload 3 claims only jobs with processing: false, and the jobs override in src/payload.config.ts gives every job Payload 4 creates that value. Jobs created before that field was added lack it (none in production); db['payload-jobs'].updateMany({ completedAt: { $exists: false }, processing: { $exists: false } }, { $set: { processing: false } }) fixes them and is safe to run before any rollback.",
    retry:
      'Safe to rerun: it drops each named index if present and recreates payload_jobs_runnable with the exact key.',
    mode: 'roll-forward',
    verify:
      'Read-only inspect payload_jobs_runnable (queue, completedAt, hasError, processingUntil, waitUntil, createdAt) with name-only options; observe the next scheduled maintenance run. processing_1 may reappear while any Payload 3 deployment still connects (its Mongoose autoIndex recreates it): harmless, since Payload 4 never queries it; drop it once no Payload 3 deployment remains.',
  },
  {
    name: '20260929_120000_location_website_menus',
    compatibility:
      'Adds explicit menu selections to locations; the prior deployment ignores them and continues choosing the first published menu of each type.',
    retry:
      'Safe to rerun: only absent fields are initialized; existing selections and explicitly cleared null values are preserved.',
    mode: 'roll-forward',
    verify:
      'Check Draft Menu and Cans Menu on each Location in Payload, then confirm the homepage and /<location> page show the selected published menus.',
  },
  {
    name: '20261005_090000_complete_beer_review_backfill',
    compatibility:
      'Replays existing source-URL upserts for every beer with legacy reviews; preserves approved/hidden moderation and leaves legacy JSON intact.',
    retry:
      'Safe to rerun after a partial failure: every valid URL is reconsidered and existing unchanged reviews are not written.',
    mode: 'roll-forward',
    verify:
      'Run scripts/check-legacy-reviews.ts; no valid legacy URL may be missing from its beer. An incomplete check exits nonzero.',
  },
  {
    name: '20261005_100000_public_form_indexes',
    compatibility:
      'Adds sparse submissionKey unique indexes without changing legacy rows and a TTL index for system rate-limit reservations. Prior app versions ignore both.',
    retry:
      'Safe to rerun: creates the same named indexes with the same options. Never remove the unique indexes while new intake code is serving.',
    mode: 'roll-forward',
    verify:
      'Inspect submissionKey_1 (unique, sparse) on all three form collections and expiresAt_1 (TTL 0) on public-form-limits. Test concurrent intake using the disposable Mongo check.',
  },
  {
    name: '20261013_090000_media_sizes_to_variants',
    compatibility:
      'Not compatible with the prior deployment: Payload 4 canary reads media sizes, so once this runs the live canary deployment serves original images instead of thumbnail/card/detail variants (pages still render, just heavier). Promote the beta.0 preview right after the migrating production build, then run `pnpm payload run scripts/rename-media-sizes.ts` to rename media the canary admin saved in between.',
    retry:
      'Safe to rerun (scripts/rename-media-sizes.ts does exactly that): the rename skips docs already moved and throws, writing nothing, if any media doc holds both sizes and variants.',
    mode: 'roll-forward',
    verify:
      'In Atlas, db.media.countDocuments({ sizes: { $exists: true } }) must be 0 and the variants count must match the former sizes count; then confirm homepage and beer-page images load the -150x150/-500x500 webp variants.',
  },
  {
    name: '20261031_160000_job_application_status',
    compatibility:
      'Sets status: reviewed on job applications that have no status. Prior app versions ignore the field, so the live deployment keeps working before and after.',
    retry:
      'Safe to rerun: it only updates applications whose status is missing, so applications already marked new or reviewed are never touched.',
    mode: 'roll-forward',
    verify:
      'In Atlas, db["job-applications"].countDocuments({ status: { $exists: false } }) must be 0; the dashboard Inbox then shows only applications submitted after the deploy.',
  },
  {
    name: '20261114_170000_rich_text_faq_jobs',
    compatibility:
      'Adds faqs.answerRich and jobs.descriptionRich built from the existing plain text and leaves faqs.answer and jobs.description untouched. Prior app versions ignore the new fields and keep rendering the plain text, so the live deployment keeps working before and after.',
    retry:
      'Safe to rerun: it only writes documents whose rich field is missing, so answers and descriptions already converted or since edited are never touched.',
    mode: 'roll-forward',
    verify:
      'In Atlas, db.faqs.countDocuments({ answerRich: { $exists: false } }) and db.jobs.countDocuments({ descriptionRich: { $exists: false } }) must both be 0; then open /faq and a job page and confirm the text reads as before.',
  },
  {
    name: '20261114_213000_rich_text_site_content',
    compatibility:
      'Adds heroDescriptionRich, aboutPhilosophyRich and aboutLocationsRich to the site-content global, built from the existing plain text, and leaves the plain fields untouched. Prior app versions ignore the new fields and keep rendering the plain text, so the live deployment keeps working before and after.',
    retry:
      'Safe to rerun: it only writes rich fields that are missing, so copy already converted or since edited is never touched.',
    mode: 'roll-forward',
    verify:
      'In Atlas, db.globals.findOne({ globalType: "site-content" }) must have a ...Rich field beside each of heroDescription, aboutPhilosophy and aboutLocations that is set; then open the homepage and /about and confirm the text reads as before.',
  },
  {
    name: '20261207_230000_drop_hall_of_fame',
    compatibility:
      'Removes beer-reviews.hallOfFame, its index, and pages.hallOfFame from the site-seo global. The prior deployment still has the Hall of Fame page; it reads a missing flag as not flagged and a missing SEO group as blank, so it keeps working, and its page stays empty as it already was. A process still running the prior build can recreate the hallOfFame index on connect; that index is unused and harmless.',
    retry:
      'Safe to rerun: $unset only matches documents that still carry the field, and the index is dropped only if present.',
    mode: 'roll-forward',
    verify:
      'In Atlas, db["beer-reviews"].countDocuments({ hallOfFame: { $exists: true } }) must be 0 and db.globals.findOne({ globalType: "site-seo" }).pages must have no hallOfFame key; then confirm a beer page still lists its reviews.',
  },
  {
    name: '20261221_120000_seed_pricing_tiers',
    compatibility:
      'Only adds pricing-tiers documents through the versioned Payload Local API. No beer fields or prices change; the prior deployment ignores the collection and retains its fixed tier table.',
    retry:
      'Safe after a partial run: matching tier/UPC pairs are skipped with all staff customizations preserved. Duplicate or conflicting tier/UPC pairs stop before any creates; review and resolve their identity without deleting customized rows, then retry.',
    mode: 'roll-forward',
    verify:
      'Confirm all eight historical tier/UPC pairs exist exactly once, newly seeded Tier 3 has a $19 four-pack, existing custom prices remain unchanged, each created tier has a version, and no beer fields or prices changed. Rollback keeps tiers and version history; down deletes nothing.',
  },
  {
    name: '20261231_120000_drop_embedded_reviews',
    compatibility:
      'Both versions display normalized beer-reviews. Pause beer edits and the Untappd job through promotion so the prior deployment cannot recreate embedded reviews.',
    retry:
      'The preflight stops before either unset if a URL is missing. Run scripts/check-legacy-reviews.ts and resolve each discrepancy with a beer manager. Retry the idempotent unsets after reconciliation.',
    mode: 'roll-forward',
    verify:
      'Check that beers.positiveReviews and _beers_versions.version.positiveReviews are absent in Atlas, and confirm the beer page displays approved reviews only.',
  },
  {
    name: '20270101_120000_seed_booking_rates',
    compatibility:
      'Only writes the new booking-rates global through the versioned Payload Local API. The prior deployment ignores it.',
    retry:
      'Safe after a partial run: it stops without writing once the global has any space, so staff edits are never overwritten. A missing Lawrenceville or Zelienople location stops it before any write; restore the slug, then retry.',
    mode: 'roll-forward',
    verify:
      'Open Booking Rates and confirm seven spaces, one Off-peak adjustment and customer checkout off, then price a booking on the Try a booking tab. down deletes nothing.',
  },
  {
    name: '20270101_130000_event_invoice_indexes',
    compatibility:
      'Only adds unique indexes on fields the prior deployment never writes, so it keeps working unchanged.',
    retry:
      'Safe to run again: creating an index that already exists does nothing. A duplicate-key error means two rows share a key; find them, fix them, then retry.',
    mode: 'roll-forward',
    verify:
      'In Atlas, confirm a unique index on event-invoices.sendKey and a unique sparse one on events.invoiceKey. down keeps them, because they stop a second invoice or event.',
  },
]

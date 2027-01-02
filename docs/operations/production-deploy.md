# Production deployment runbook

## Scope and accepted risk

This runbook governs production releases that may run Payload migrations. Vercel production builds run `pnpm migrate` before the deployment is promoted. Finish preflight **before starting the production build**, not just before assigning the domain.

Migrations can mutate MongoDB before a build later fails. In that case, the prior deployment can remain live against a partially mutated database; the process is **not atomic**. Do not retry, roll back, or restore from memory. Use the compatibility, retry, mode, and verification evidence for every pending migration in [`src/migrations/recovery/index.ts`](../../src/migrations/recovery/index.ts), then record the decision below. Keep that manifest in its subdirectory: `payload migrate` treats every `.ts`/`.js` sibling of `src/migrations/index.ts` as a migration and calls `up()`.

Payload's migration down operation is batch-scoped, not per-migration recovery: it acts on the latest recorded batch and cannot clean up an unrecorded failed migration. This runbook does not authorize `migrate:down`. Recover failed pending migrations by a manifest-approved retry or an explicitly reviewed targeted roll-forward or cleanup procedure.

Do not place credentials, cluster names, recovery-point IDs, or other production evidence in this document or in source control.

## Release owner and recovery-point evidence

Before merging, name one release owner responsible for this release and record the following in the release record:

- release owner and a reachable escalation contact;
- the Atlas recovery-point ID and timestamp verified for the selected production database;
- the person authorized to request a restore and the restore owner who will execute it;
- the release commit, preflight workflow run URL, pending migration names and non-secret target fingerprint from the production migration status check.

A release is blocked if the recovery-point ID, timestamp, restore authorization, restore owner, or target fingerprint is missing.

## Custom domains (SEO)

Apex `lolev.beer` is the canonical host. `www.lolev.beer` must be attached to the same Vercel project with a valid certificate, then 301 to `https://lolev.beer` (`vercel.json` already declares that redirect). A missing www cert (`ERR_CERT_COMMON_NAME_INVALID`) drops users and crawlers who type www.

`vercel.json` also 308s common guessed URLs (`/careers`, `/calendar`, `/menu`, `/on-tap`, `/hours`, `/shop`, bare taproom names, root favicon paths) to their real pages; `tests/int/vercel-redirects.int.spec.ts` rejects redirect chains. `next.config.mjs` 307s legacy `/api/media/file/*` links to the Blob store named in `BLOB_READ_WRITE_TOKEN` (no redirect without the token, so local uploads keep working).

## Pre-merge checks

Run these commands in CI or a local checkout before merging. The build must use a disposable, non-production database context supplied by the approved non-production secret wrapper; the wrapper must reject a production database target. Do not run the build unless the non-secret target fingerprint has been checked against the production fingerprint.

```bash
pnpm type-check
pnpm lint
pnpm test
VERCEL_ENV=preview pnpm build
pnpm test:e2e
```

Release is blocked if any required command is unavailable, including `pnpm test:e2e`. Operators must not skip an unavailable gate or record it as passed.

`VERCEL_ENV=preview` ensures `migrate:prod` skips migrations. The non-production wrapper must make a production `DATABASE_URI` unavailable to the build process in CI and local use. Record each result.

## Production migration status

Run [Production migration status](../../.github/workflows/migration-status.yml) from `main` in GitHub Actions. The workflow uses a short-lived GitHub identity to ask the **live** Vercel deployment for a read-only ledger snapshot. It compares that snapshot to the selected commit's migration filenames without checking out or running that commit's code. No GitHub database secret, local `.env`, or production `pnpm migrate:status` is needed.

- **Status** (default): `gh workflow run migration-status.yml --ref main` checks the live commit, not the latest preview. Pending migrations fail the check.
- **Preflight**: `gh workflow run migration-status.yml --ref main -f phase=preflight -f commit="$SHA"` checks a candidate by full Git SHA. Pending names are expected here; a successful read does not approve them. Review them before merge and repeat for the exact merged SHA before starting a production build. Omitting the commit selects the dispatched `main` revision.
- **Verify**: `gh workflow run migration-status.yml --ref main -f phase=verify -f commit="$SHA" -f fingerprint="$FINGERPRINT"` checks that the release SHA is live, the database fingerprint matches preflight, and no release migration remains pending. Use the fingerprint from the preflight summary.

Record both run URLs and results in the release record. The fingerprint identifies the Vercel project, MongoDB cluster and database without printing connection details. Logs and job summaries are public: never enter credentials, database names or recovery evidence. If the check is unavailable, the target changes, or the ledger is empty, stop and investigate. Do not substitute an app health probe or successful build log. Migration records do not prove the data invariants or replace the recovery-point checks below.

## Confirm pending migrations and recovery evidence

For each pending migration, review its entry in [`src/migrations/recovery/index.ts`](../../src/migrations/recovery/index.ts).

For `20260826_211000_normalize_recurring_food`, record read-only counts for normalized schedules and exclusions and investigate duplicate-key errors before retrying. A retry is eligible only when both counts are at or below the migration's 10,000-row prefetch limit and no duplicate-key state remains unresolved; otherwise use a reviewed roll-forward procedure.

For `20260826_212000_add_payload_jobs_indexes`, use a read-only index inspection. Confirm all of the following exact source-defined specifications before retrying or marking verification complete:

| Index | Key specification, in order | Options |
| --- | --- | --- |
| `payload_jobs_runnable` | `{ queue: 1, processing: 1, hasError: 1, completedAt: 1, waitUntil: 1, createdAt: 1 }` | `{ name: 'payload_jobs_runnable' }` |
| `payload_jobs_schedule_dedupe` | `{ taskSlug: 1, queue: 1, completedAt: 1, createdAt: 1 }` | `{ name: 'payload_jobs_schedule_dedupe' }` |

Do not manually invoke a maintenance cron to prove these indexes. Observe the next normally scheduled maintenance run through the approved operational surface and record its outcome.

For `20260927_020000_payload_jobs_runnable_processing_until` (the Payload 4 upgrade), the table above no longer describes `payload_jobs_runnable`. Inspect it the same read-only way against this specification:

| Index | Key specification, in order | Options |
| --- | --- | --- |
| `payload_jobs_runnable` | `{ queue: 1, completedAt: 1, hasError: 1, processingUntil: 1, waitUntil: 1, createdAt: 1 }` | `{ name: 'payload_jobs_runnable' }` |

The migration also drops Payload 3's `processing_1` index, but any Payload 3 deployment that still connects (the prior deployment during the release, or one rolled back to) recreates it through Mongoose autoIndex. That is harmless, since Payload 4 never queries it, so its presence does not fail verification. Once no Payload 3 deployment remains, drop it with `db['payload-jobs'].dropIndex('processing_1')`.

Rolling the app back from Payload 4 to Payload 3, including a Vercel Instant Rollback, needs no data step for jobs Payload 4 created: Payload 3 claims only jobs with `processing: false`, and the jobs override in `src/payload.config.ts` sets it on every new job. Only jobs created before that field was added lack it (none in production); the `updateMany` in that migration's recovery-manifest entry fixes them and is safe to run before any rollback.

## Failed Google Sheets field removal decision

If a build fails after `20260830_100000_drop_google_sheets_fields` unsets the fields, the still-live prior deployment's Google Sheets endpoint can no longer import location events, food, or hours from configured URLs, and menu sync uses only its environment fallback. The release owner must immediately choose and record one of two paths: deploy a compatible roll-forward that removes the prior endpoint from live traffic, or perform an Atlas restore under the isolated-target and write-reconciliation controls below. Do not leave the prior deployment serving with degraded sync while awaiting a later release.

## Normalization verification invariants

Use read-only source and normalized-data inspection; record expected and actual values in the release record.

- **Beer reviews:** Expected count is the number of distinct legacy review source URLs for reviews with both a URL and text. Each normalized document must retain the corresponding legacy beer association. Enumerate every skipped legacy review with beer ID, array position, and reason (missing URL or text), and enumerate every URL associated with more than one beer as a conflict requiring resolution before pass.
- **Recurring food schedules:** Form the candidate set from every populated legacy `(location, day, occurrence)` slot. The actual count of normalized records matching that set must equal the count of distinct candidate keys. Enumerate any duplicate candidate key, absent normalized key, and pre-existing normalized match.
- **Recurring food exclusions:** Form the candidate set from every legacy `(location, date)` where `date.split('T')[0]` matches `YYYY-MM-DD`. The actual count of normalized records matching that set must equal the count of distinct candidate keys. Enumerate every invalid date, duplicate candidate key, absent normalized key, and pre-existing normalized match.
- **Completion marker:** Confirm the recurring-food global `normalizedAt` is set only after both schedule and exclusion invariants pass.

## Backup verification and Atlas restore controls

Before promotion, confirm and record all of the following:

- The selected database has a restorable Atlas recovery point from before the release begins.
- The recovery-point ID and timestamp are captured in the release record.
- The restore owner has confirmed access and the approved isolated-target restore procedure.
- The release owner has reviewed the pending migrations' compatibility, retry, mode, and verification evidence in [`src/migrations/recovery/index.ts`](../../src/migrations/recovery/index.ts).

Atlas restore always starts into an isolated target for validation; do not replace or cut over production directly from a recovery point. Before any production replacement or cutover, the release owner must record the recovery-point-to-cutover time gap, quiesce writes, preserve post-recovery-point writes, and reconcile them into the validated restored state. If preservation or reconciliation is not feasible, the owner with data-loss authority must explicitly approve the defined loss before cutover. Record the quiescence time, preservation location/reference, reconciliation outcome or loss approval, and the isolated and production target fingerprints.

## Vercel promotion and post-deploy checks

1. Confirm the production build uses the exact commit reviewed in preflight. A Vercel preview is not a production release.
2. Confirm the build outcome. If it fails after migrations begin, treat the database as potentially partially mutated and use the failure table before retrying.
3. After promotion, verify `/api/health` returns its expected healthy response. The GitHub README health badge polls the same production URL through Shields.io and can lag by several minutes.
4. Open the public routes relevant to the release and confirm they render and fetch data successfully.
5. Complete an admin login with an authorized account and confirm the affected admin surfaces load.
6. Run **Verify** with the release SHA and preflight fingerprint. Record the result.
7. Confirm scheduled cron activity is visible through the approved operational surface and investigate any missed or failing job. The maintenance cron only runs from 06:00 to 07:55 UTC, so outside that window check the next one rather than treating silence as a failure.
   In Background Jobs, expect several **Untappd review photos** batches starting at 06:05 UTC. Check their run logs for removed and inconclusive counts. The job clears only the photo link after two failed thumbnail checks and a failed original (403, 404 or 410). Rate limits and unusual failure counts pause cleanup for a retry; investigate repeated failures before intervening.
8. Inspect Sentry for new release-related errors and record the result. The site sends `Content-Security-Policy-Report-Only` (built in `cspReportOnly()` in `next.config.mjs`), and production violations arrive in Sentry as CSP security reports. A new blocked host there means the release loads something the policy doesn't list; add it before the policy is ever switched to enforcing.
   For images, run `pnpm monitor:images` with the Vercel and Sentry CLIs signed in. The rolling 24-hour report separates verified crawlers, other verified bots, and command-line clients first. Probable automation requires at least 10 failures from 5 distinct addresses sharing a TLS fingerprint and the same unusual Accept header (missing, wildcard only, or a modern Chrome signature requesting WebP without AVIF). A wildcard probe also counts its JPEG/PNG retry when the address and fingerprint match and the referrer is a lolev.beer optimizer URL with HTML-escaped width and quality parameters. Addresses with HTML, JavaScript, CSS or React navigation traffic in that window are excluded from this inference. The rest are unexplained, not confirmed visitor failures. No network provider is automatically classified.
   The [Image delivery dashboard](https://lolevbeer.sentry.io/dashboard/11322922/) counts browser load failures on public production pages separately for optimized images and review thumbnails, once per page path, source and signal per document. `interacted` means the browser recorded activation before the failure, not proof of a human. WebDriver is `automation`; failures before interaction or without activation support are `unconfirmed`. Browser reports can overlap edge failures or be blocked; don't add the two counts.
   Open an event’s `image` context for the first failed image in that group. It includes a sanitized public filename, requested width and quality (or crop width and height), and browser-reported HTTP status, protocol, duration and byte counts when available. A missing status or zero bytes can reflect browser restrictions or caching; neither proves a server failure.

## Failure decision table

| Condition | Decision | Required evidence and action |
| --- | --- | --- |
| A manifest entry permits retry and all of its stated preconditions hold | Retry | Preserve the build and migration error, repeat preflight for the failed SHA, confirm its target fingerprint, and retry only through the approved production release path. Verify using the manifest evidence. |
| A pending migration partially failed and is not recorded in the migration ledger | Targeted cleanup, then resume | Use a separately reviewed targeted cleanup or controlled procedure that makes the immutable `up()` safely complete. Capture the error, target fingerprint, and ledger evidence that the failed migration is unrecorded; only then resume the normal runner. A later normal forward migration cannot run first. |
| A failed migration is recorded, or a separately controlled procedure has explicit ledger evidence that it no longer blocks the runner | Forward migration | Prepare an explicitly reviewed forward migration compatible with the observed state. A later normal forward migration is permitted only after that ledger evidence exists; otherwise it requires separately controlled execution with ledger evidence. Do not invoke `migrate:down` or recreate removed schema or indexes contrary to the manifest. |
| A migration is `restore` and compatibility cannot be recovered by rolling forward | Atlas restore | Obtain release-owner authorization, restore to an isolated target, validate it, then satisfy the write-quiescence, preservation/reconciliation, or explicit-loss-approval controls before any cutover. |
| Considering a Payload batch down operation | Not authorized by this runbook | Capture the exact latest applied batch and obtain a separate reviewed procedure proving every migration in that batch has a safe, applicable down path and all guards pass. This runbook supplies no `migrate:down` command. |

## Release record template

Copy this template into the approved release-tracking system; do not commit completed production evidence to this repository.

```text
Release commit:
Release owner / escalation contact:
Preflight workflow run URL:
Selected database target fingerprint before promotion:
Pending migration names before promotion:
Migration recovery modes and evidence reviewed:
Migration ledger evidence for recovery decision:
Google Sheets failed-build decision and time:
Normalization expected/actual counts and skipped-key evidence:
Payload-jobs index inspection result:
Next scheduled maintenance-run observation:
Atlas recovery-point ID:
Atlas recovery-point timestamp:
Restore authorization owner:
Restore execution owner:
Isolated restore target fingerprint:
Recovery-point-to-cutover gap:
Writes quiesced at:
Post-recovery-point write preservation reference:
Reconciliation result or explicit data-loss approval:
Vercel production deployment:
Build result:
Post-deploy /api/health result:
Public-route result:
Admin-login result:
Verification workflow run URL, result and target fingerprint after promotion:
Cron-visibility result:
Sentry result:
Rollback decision (retry / roll forward / Atlas restore / none):
Decision evidence and approver:
```

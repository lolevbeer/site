# Lolev Beer

[![CI](https://github.com/lolevbeer/site/actions/workflows/ci.yml/badge.svg)](https://github.com/lolevbeer/site/actions/workflows/ci.yml)
[![Vercel](https://img.shields.io/github/deployments/lolevbeer/site/Production?label=vercel&logo=vercel)](https://lolev.beer)
[![health](https://img.shields.io/website?url=https%3A%2F%2Flolev.beer%2Fapi%2Fhealth&up_message=ok&down_message=unhealthy&label=health)](https://lolev.beer/api/health)

Brewery website for [lolev.beer](https://lolev.beer), built with Next.js 16 and Payload CMS 4, deployed on Vercel.

The badges above are, in order: the `CI` workflow on `main` (type-check, lint, Vitest, then a disposable production build and Playwright smoke), the latest GitHub `Production` deployment, and live `GET`/`HEAD` `https://lolev.beer/api/health`. Shields caches the health badge for a few minutes.

## Setup

Requires Node 24.22.3+ (Payload 4's minimum; CI reads `engines.node` from `package.json`) and pnpm 11 (`package.json` pins `packageManager` to pnpm 11).

1. Clone the repo
2. `cp .env.example .env` and fill in your values. `DATABASE_URI` and `PAYLOAD_SECRET` are required; do not leave `PAYLOAD_SECRET` as the documented placeholder. Production also requires `BLOB_READ_WRITE_TOKEN`. Slack, cron, revalidation, and geocoding keys are optional — see `.env.example`.
3. `pnpm install && pnpm dev`
4. Open `http://localhost:3000`

Payload admin is at `/admin`. Follow the on-screen instructions to create your first admin user.

### Dependency security

Security floors live in `pnpm-workspace.yaml`. Regenerate `pnpm-lock.yaml` with
the pinned pnpm version using `pnpm install --no-frozen-lockfile`; preserve the
Ably patch and `allowBuilds` policy.

The 2026-10-17 review of [#256](https://github.com/lolevbeer/site/issues/256)
confirmed the original floors are met on every locked major line:
`brace-expansion` 1.1.21 / 5.0.12, `fast-uri` 4.2.2, and `undici`
6.29.0 / 7.30.0 / 8.11.2. The follow-up updates `sharp` to 0.35.5 and
`source-map-js` to 1.2.2, with overrides preventing vulnerable resolutions.

`pnpm audit` still reports [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
for `braces` 3.0.3; no patched release is published. It appears through both
production dependencies (Payload/Sass tooling) and development tooling
(ESLint/Vite/Vitest). Dependency presence does not establish that a public
request can reach the vulnerable pattern parser; production exploitability
remains unproven. Do not suppress the advisory. Recheck for an upstream fix,
and confirm Dependabot resolution after the updated lockfile reaches GitHub
and its dependency graph refreshes.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **CMS:** Payload CMS 4 (MongoDB)
- **Styling:** Tailwind CSS 4, shadcn/ui
- **Maps:** Mapbox GL
- **Monitoring:** Sentry
- **Storage:** Vercel Blob
- **Deployment:** Vercel
- **Tests:** Vitest and Playwright

The footer offers system, light, and dark themes, persisted as `lolev-theme` in
local storage. The frontend layout's shared `ThemeProvider` must wrap both the
page content and footer; the footer stays outside `LocationProvider` so its
taproom content remains in the HTML shell.

Homepage links preserve browsing context: **Next Event** opens the advertised
taproom's agenda via `/events?loc=<slug>` (or `/events` when no event is shown).
The draft and cans sections link to their corresponding catalog availability
filters while retaining the visitor's selected taproom.

## Scripts

```bash
pnpm dev                 # Start the development server
pnpm build               # Production build (runs pending migrations first on Vercel production)
pnpm start               # Serve a production build
pnpm type-check          # TypeScript check
pnpm lint                # ESLint
pnpm test                # Tests (Vitest)
pnpm test:e2e:install    # Install Chromium for Playwright
pnpm e2e:seed            # Seed a disposable database for the release smoke test
pnpm test:e2e            # Run Playwright against the built server on port 3100
pnpm migrate             # Run pending Payload migrations against DATABASE_URI
pnpm migrate:status      # Show migration status on a disposable local database
pnpm generate:types      # Regenerate Payload types
pnpm generate:importmap  # Regenerate Payload import map
```

`pnpm e2e:seed` writes admin and FAQ fixture data. By default it accepts only a
loopback MongoDB target. A remote target is allowed only when
`E2E_DISPOSABLE_DATABASE=1` and the database name ends in `-e2e` or `-ci`; the
seed also refuses `PAYLOAD_DROP_DATABASE=true`. Set `E2E_ADMIN_EMAIL` and
`E2E_ADMIN_PASSWORD` only for local or CI smoke tests. Never point the seed or
Playwright release smoke test at production.

## Health check

`GET /api/health` validates the server environment and pings MongoDB through
Payload. It returns HTTP 200 with generic `{"status":"ok"}` when healthy or HTTP
503 with generic `{"status":"unhealthy"}` when unavailable. `HEAD /api/health`
runs the same probe and returns the same status with an empty body so uptime
badges that send HEAD (including the Shields.io website badge on this README)
match GET. Every response sets `Cache-Control: no-store` and never exposes
dependency, failure-stage, or error details.

The health badge polls production `https://lolev.beer/api/health` and shows `ok`
for HTTP 200 or `unhealthy` for HTTP 503, timeouts, or other unsuccessful
responses. It is not a substitute for the post-deploy checks in the
[production deployment runbook](docs/operations/production-deploy.md).

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests and
pushes to `main`:

1. **checks** — `pnpm type-check`, `pnpm lint`, and `pnpm test`
2. **release-smoke** — seed a disposable MongoDB, `pnpm build` with
   `VERCEL_ENV=preview` (migrations skipped), then Playwright against
   `http://127.0.0.1:3100`

[`.github/workflows/claude-code-review.yml`](.github/workflows/claude-code-review.yml)
runs Claude Code Review on pull requests. It skips bot actors (Dependabot) and
fork PRs, which can't read its token. No check is required to merge.

The CI badge reflects the latest `main` run of that workflow. Preview and
production deploys still go through Vercel auto-deploy; the Vercel badge is the
GitHub `Production` deployment status, not a preview.

## Migrations on deploy

For a read-only production check, run **Actions → Production migration status →
Run workflow** on `main` with the default `status` option, or run
`gh workflow run migration-status.yml --ref main`. It checks the commit actually
serving `lolev.beer`, even when `main` is ahead. The job summary lists missing
migrations. GitHub never receives database credentials. See the
[release checks](docs/operations/production-deploy.md#production-migration-status)
for preflight and post-deploy verification.

`pnpm build` runs `migrate:prod` first, which executes pending migrations before
Vercel promotion only when `VERCEL_ENV=production`. Builds skip migrations only
when `VERCEL_ENV` is not `production`; local and CI builds must use a
non-production, disposable database context. Retry eligibility is
migration-specific. For recurring-food normalization, record the normalized
schedule and exclusion counts, confirm both are at most 10,000, and confirm
there is no unresolved duplicate-key state; otherwise use a reviewed
roll-forward. Review the migration [recovery
manifest](src/migrations/recovery/index.ts) and [production deployment
runbook](docs/operations/production-deploy.md) before recovery.

A failed build can leave partial database mutation while the previous
deployment remains live. The recovery manifest and runbook determine whether
an approved retry or targeted roll-forward is permitted. Where the manifest
requires it, an immediate compatible roll-forward or isolated Atlas restore is
mandatory. Rolling back the deployment does not reverse database mutations.
Migrations live in `src/migrations/` and are registered in
`src/migrations/index.ts`. `payload migrate` auto-discovers every `.ts`/`.js`
file in that directory except `index.ts`; keep the recovery manifest in
`src/migrations/recovery/` so it is not treated as a migration.

## Collections

- **Beers** — Beer catalog with styles, ABV, pricing, Untappd ratings, and 3D can label textures (generated in the admin from label art + metallic-mask PDFs, or from a Label Lab `.label` by Fill from label; rendered by `components/beer/beer-can-3d.tsx`). In the Beers list, anyone who can update beers can fill an empty Tag or Untappd URL from the table with Payload's select (the Untappd one searches by the beer's name on open, or by typed text, and lists the exact name match first, marked ★; a blank Synced rating on a beer with no Untappd URL shows the same search, and picking a beer there saves its URL, which fetches the rating; on a beer that already has a URL it reads "Needs more ratings"); a beer with a pending draft saves the value as a draft
- **Beer Reviews** — Approved customer reviews attached to beers
- **Styles** — Beer style definitions
- **Tags** — Reusable single-value labels for beers
- **Menus** — Draft and can menus per location
- **Products** — Menu items linking beers to menus
- **Events** — Brewery events calendar
- **Recurring Events** — Date-less monthly event definitions scoped to a calendar year
- **Food** — Food truck schedule
- **Food Vendors** — Food truck vendor directory
- **Recurring Food Schedules** — Normalized monthly food-truck slots (system collection)
- **Recurring Food Exclusions** — Dates a recurring food slot does not run (system collection)
- **Locations** — Brewery locations with hours. In the admin, the weekly hours are one table (admins only) with Google's regular hours alongside once a Google place ID is set; the Hours tab lists the taproom's upcoming Special Hours; and Visitor information → Address & map previews the Directions URL on a map, checks the place ID against Google (offering to copy Google's address and phone), and warns when Map coordinates are more than 50 m from the Directions URL's pin
- **Holiday Hours** — Holiday hour overrides. A nightly job (`src/jobs/check-google-hours.ts`) compares each active taproom's hours, overrides included, with its Google Business Profile and posts any difference to Slack. It compares the next seven days, plus every later day that has special hours on Google or a Special Hours entry here, so a holiday entered on Google is picked up the same night. When a day differs and has no Special Hours entry, the job adds one that matches Google (named "Hours from Google") and links it in the Slack message, so Google wins over the weekly hours one day at a time. A day that already has a Special Hours entry, or that Google shows as split or open 24 hours, is only a proposal; weekly hours and existing entries are never changed, and nothing is written to Google. To turn it on: in a Google Cloud project approved for the Business Profile API, enable My Business Business Information API, set the OAuth consent screen's audience to Internal (an External app left in Testing loses its sign-in every seven days), and create an OAuth client (Desktop app); set `GOOGLE_BUSINESS_CLIENT_ID` and `GOOGLE_BUSINESS_CLIENT_SECRET`; run `node scripts/google-business-signin.mjs .env.local` and sign in as a manager of the profiles, which writes `GOOGLE_BUSINESS_REFRESH_TOKEN`; copy all three values to the Vercel project's production environment, where the nightly job runs; then fill in **Google place ID** on each Location (Visitor information → Address; the admin looks the ID up on Google and shows the listing's name and address in green when it matches), and optionally pick the channel under Content → Slack Channels → "Hours that differ from Google" (default `#events`). An unresolved difference is re-posted each night. If the credentials are missing, Google rejects the request (the message carries Google's reason; `invalid_grant` means run the script again), a place ID has no managed profile or no regular hours, Google marks the listing closed, or Google has put its own hours on the listing, the job says so in the same Slack channel instead of skipping silently
- **Distributors** — Distribution partners with geocoded locations, in any US state or DC or another country (`country`, ISO-2; blank = US). Bulk-add them from the admin Sync page's "Distributor CSV" upload, previewing with Dry run first; blank city/state/country are filled from Mapbox (set the server-only `MAPBOX_GEOCODING_TOKEN`), and optional `latitude`/`longitude` columns skip geocoding; the format (and instructions an agent can follow to convert raw sales data) is in [`public/distributor-csv-import.md`](public/distributor-csv-import.md)
- **FAQs** — Frequently asked questions
- **Label Masters** — Label Lab `.master` files that beer label images are rendered on (beer managers and admins; ID and name read from the file). Upload one per master ID your labels name, and replace a master's file to update it rather than adding a duplicate
- **Media** — Image uploads (Vercel Blob storage)
- **Users** — Admin users with role-based access

## Public events page (`/events`)

- **Never public: an event's `description`.** The field is staff-only (field access). The public counterpart is `summary` (max 300 characters, shown on the event page). Public rows and `.ics` files use the event title (`organizer`); the JSON-LD `description` uses `summary` when set, else the title.
- **Regulars.** Recurring occurrences with the same title, taproom, start time, and weekday collapse into one "Regulars" row when they repeat weekly: every gap is whole weeks and at least half are exactly one week. That tolerates a holiday skip or a 1st–4th schedule. A one-off that matches the series (an override of one week) joins it. Monthly or every-other-week series stay in the dated list.
- **Shareable links.** `eventPageUrl(id)` builds `/events/<id>` (the id URL-encoded; recurring occurrences are `recurring-<definition>-<date>`). The Event JSON-LD `url` and the `.ics` `URL:` always point there; an event's own site goes on the JSON-LD `offers.url`. Rows on `/events` keep an `#event-<id>` anchor (`ScheduleList anchors`, plus one per collapsed occurrence under Regulars) so older shared links still land. The page scrolls to the hash once hydration applies `?loc=` and the row exists.
- **Row links.** Agenda rows (events and food, everywhere `TimelineItem` is used) are not whole-row links. Event rows on `/events`, the homepage and taproom pages pass `detailHref`, so the title opens the event's own page (Regulars link their next occurrence); a ticketing site still shows its own "Tickets ↗" link, and any other site appears only on the event page. Rows without `detailHref` (food) keep the old behavior. Link names include the title for screen readers.
- **Event pages.** `/events/<id>` (`src/app/(frontend)/events/[id]/page.tsx`) shows one upcoming public event or recurring occurrence: date and time, taproom link and address, public `summary`, image, Tickets/Website link and Add to calendar, with Event, BreadcrumbList and WebPage JSON-LD. It reads through `getPublicEventById`, so private, past and unknown ids 404. `/og/event/<id>` renders its social card, and the sitemap lists every event `/events` lists.
- **Add to calendar.** `/events/<id>/calendar.ics` serves one upcoming public event as iCalendar (TZID `America/New_York`, with no `DESCRIPTION`). It reads anonymously through `getPublicEventById`, so private events and descriptions never ship. Unknown ids 404 with `no-store`. robots.txt disallows the route and the link is `nofollow`. Only `/events` passes `ScheduleList calendar`; the homepage and taproom pages link to `/events` instead.

## Admin editing

The sidebar starts with **Dashboard** and, for admins, **Sync**. **Taproom
Operations** puts menus and special hours first, followed by **Beer Catalog**,
**Food & Events**, **Hiring**, **Website**, and **Administration**. Use the
section headings to collapse groups you rarely use. The full-screen menu
shows links side by side when they fit. Labels such as Other
Menu Items (`products`), Food Bookings (`food`), Events Recurring
(`recurring-events`), Food Recurring (the `recurring-food` global), Event
Inquiries (`event-inquiries`), Donations (`donation-requests`), Special Hours
(`holiday-hours`), Content (the `site-content` global), SEO (the `site-seo`
global), and Job
Openings (`jobs`) do not rename collection slugs or API fields. Background Jobs
is the system queue, separate from hiring.

- **Fields:** Related fields share rows that stack when the form gets narrow,
  including beside live preview. Short pairs such as start and end times stay
  together on phones. FAQ visibility, job publication and review approval sit
  beside the text they control. Staff roles and assigned taprooms are together.
  Open the labeled sections for less frequent tasks such as changing page URLs,
  editing event contacts or setting up Google hours sync.
- **Beer and menus:** The beer editor groups **Details & pricing** on the first
  tab, followed by **Label & images** and **Untappd & reviews**. Catalog visibility
  is beside the public description; hiding a beer leaves it on menus. The recipe
  number, last editor and reviews appear after the first save. **Label & images**
  shows the can image first. To generate it from PDFs, select the label art and
  optionally a metallic mask. **Remove mask** keeps the art PDF selected.
  The beer list supports inline Tag/Untappd fill. **Fill from label** at the top of the first
  tab reads a Label Lab `.label` file into the form (name,
  ABV, style, hops, UPC, and the UPC's tier prices and glass) and lists what it
  changed, then renders the beer's label images (texture, metallic map, beer
  image, menu sprite) from the same file on a Label Master. When a master's ID
  matches the one the label names it renders at once; otherwise the newest is
  preselected, the field says no master matches, and nothing renders until you
  click **Render images**. After a render, choosing another master renders
  again. The images upload to Media as they render and the render goes on if
  you leave the tab, but nothing saves until you save the beer: while the images
  render the field says to wait before saving, it shows the same status when you
  come back to the tab, and a toast reports a render that ends while you are on
  another tab. With no masters uploaded the text still fills. A label that keeps
  its master's barcode stores none of its own, so its UPC (and the prices and
  glass) come from that master when it is uploaded. Labels older than Label Lab's v3 format, and
  v3 labels that still carry the legacy collab folders, must be opened and
  saved in Label Lab first; the field says so. The UPC field shows its
  price tier. Label Lab's render bundle and fonts are vendored in
  `vendor/label-render/` and `public/label-fonts/`; refresh them with
  `scripts/vendor-label-render.sh <art-files checkout>`. **Label Masters**
  (Beer Catalog; beer managers and admins) holds the Label Lab `.master` files
  that label images are rendered on: upload each once, and its ID and name are
  read from the file (anything that isn't a Label Lab master is rejected), and
  replacing a master's file takes on the new file's ID. Upload one master for
  each master ID your labels name (Label Lab's own copies, whose IDs labels
  were saved against); to update a master, replace its file rather than
  uploading a second copy. On Vercel the admin sends a master from the browser
  straight to Blob storage, so one bigger than Vercel's 4.5 MB request limit
  still uploads (up to 50 MB). Price
  labels identify serving size and dollars. Menu name, taproom and menu type
  sit above **Menu items** and **Display settings**. Each item is one
  line that doesn't collapse (`MenuItemsField`): drag handle, number, picker, a
  closed **Price & promotion** toggle (**Price** on draft and other menus) whose
  label lists any value set, and the row's ⋯ menu (move, add, duplicate,
  remove). The toggle opens by itself when a save rejects its values; on narrow
  phones it sits under the picker. Live preview fits the board to a 16:9 TV
  frame and shares the screen equally with the editor on desktops. Rows have
  no copy/paste. Blank item rows still represent empty taps; blank price
  overrides use catalog prices. Cans retain automatic newest-recipe ordering.
- **Pricing tiers:** Admins and beer managers manage **Beer Catalog → Pricing
  Tiers**. Each tier has a unique number and 12-digit UPC, an optional series,
  full pour and 4-pack prices, and glassware. Entering a matching UPC or filling
  from a label sets those defaults in the beer form. Spaces and hyphens in the
  UPC are ignored. Check **Keep custom prices** on a beer to protect its prices
  from both fills and bulk updates. Opening a beer never resets its prices.
  Saving a tier records a version without changing existing beers. Choose
  **Preview price changes**, select the beers to change, then confirm. Published
  prices change immediately; draft edits stay in draft. Single cans and automatic
  half pours recalculate, but manual half pours, glassware and menu overrides
  stay as entered. If the tier or a selected beer changes, preview again.
- **Collection lists:** Status sits beside the name on beers, menus and inbox
  submissions. Events show both times, menus show the last editor, and stockists
  show the state or province. **Columns** still remembers your choices.
  On Events and Food Bookings, collapse the recurring section to see more dated
  rows. Its create button stays available when you have permission.
- **List search:** The search box on Event Inquiries, Donations
  and Job Applications matches name, email and phone (plus company,
  organization or event name); Dated and Recurring Events match organizer and
  summary; Distributors match name, city and address; Pricing Tiers match UPC
  and series. Other lists search their title only. GraphQL is turned off; the
  API is REST only.
- **Dated events and bookings:** The date and times sit with the taproom.
  Dated and recurring events put Public summary next to Staff notes when
  space allows. Private events have no public summary field.
- **Recurring series on Events:** The Events list shows this year's and later
  recurring series above the dated rows, in the same columns, with the repeat
  pattern in the Date column ("Repeats") and times in taproom time. Rows and the
  "Add Recurring" button open the Events Recurring forms. Search, filters
  and sorting apply to the dated rows only; the block shows up to 50 series.
- **Recurring food on Food Bookings:** For admins, event managers and food
  managers (the roles that can open the grid), the Food Bookings list shows
  this year's and later active Food Recurring slots above the dated rows, one
  row per vendor, taproom and weekday, with the weeks in the Date column
  ("Repeats", e.g. "First & Third Friday · 2026"). Rows and the "Add Recurring"
  button open the Food Recurring grid, where the schedule is edited. Search,
  filters and sorting apply to the dated rows only.
- **Scheduled publish:** On a beer or menu, the calendar icon beside Save Draft
  schedules a publish (or unpublish) for a set time; check the Type choice
  before saving. A job runner wakes every five minutes, so it goes live within
  five minutes of that time. It publishes whatever the latest draft is at that
  moment, as the person who scheduled it, and upcoming schedules are listed in
  the same drawer and under Background Jobs.
- **Background Jobs:** Admins can see which tasks are queued, scheduled,
  running, completed, failed or cancelled. Refresh for the latest status.
  Open a job for its failure message and expand **Run data** for the full
  error, input and task details.
- **Rich text:** FAQ answers and job descriptions are rich text: paragraphs,
  bold, italic, links and lists. Job descriptions also take section headings
  (h2 and h3, under the page's h1; a save that skips a level is refused) and
  FAQ answers a small one (h4, under the question). Each keeps a hidden plain-text copy, filled on
  save, that the structured data and `llms-full.txt` read. The built-in FAQs
  with live hours and phone numbers still live in `lib/utils/faq-schema.ts`.
  In Content, the homepage introduction and the About page's Our
  Philosophy and Our Locations are rich text too, with the same hidden
  plain-text copy. The About sections take no headings (each sits under the
  page's own heading). The homepage introduction takes h2 and h3 under the
  page's h1, with the same skipped-level check, and has alignment buttons; text
  with no alignment picked is centred, on the site and in the editor.
- **Applications on a job:** Once saved, a job opening lists its applications
  at the bottom of the form (admins only; nobody else gets rows).
- **Saved filters:** Event Inquiries, Donations and Job
  Applications have query presets: save a list's filters, columns and sort,
  keep it private or share it with everyone or named people. Only people who
  can open a list can see or make its presets.
- **Trash:** Deleting a beer, menu, event, recurring event, job opening, FAQ,
  food vendor, stockist or inbox submission moves it to that list's **Trash**
  tab, where it can be restored or deleted for good. Only people who could
  delete before can trash. A trashed item disappears from the site and the
  public API at once and keeps its slug and recipe number, so a new beer with
  the same name gets a numbered slug. Inbox submissions hold contact details:
  empty the trash to remove them for good.
- **Preview:** A saved beer or menu shows two icon buttons beside Save Draft: a
  link icon that copies the public page's full URL, and a new-tab icon ("Open
  preview") that opens that page. Both use the site the admin is open on, so
  they work on preview deployments too. The public page shows published content
  only. On a menu, the icon to their left opens **live preview**: the draft board
  beside the editor, following edits before they are saved. It loads
  `/m/<url>/preview`, a staff-only page (404 when signed out) and the only page
  the site allows inside a frame.
- **Hours:** In Locations, **Hours & operations** puts each day's opening and
  closing times together, including on a phone. Save a new taproom before
  assigning its menus or using **Mark Lines Cleaned Today**. Set the timezone
  under **Visitor information → Address & map**.
- **Event privacy:** Staff notes (`description`) remain signed-in-only; Booking
  notes and contacts remain admin/event-manager-only. A dated event matching a
  series' name, location and date replaces the whole occurrence, not individual
  fields. Website listing fields are separate from staff notes.
- **Events Recurring:** Choose a weekday and which occurrences to include each
  month. **All** includes fifth occurrences where they exist. Open **Dates &
  skips** to see the year and select a date to skip or restore it, then **Save**.
  Changing the pattern keeps earlier skips; those outside the new pattern are
  listed separately. Clear **Active** to pause the series without losing dates.
- **Recurring food:** Taproom tabs count filled slots for the selected year.
  First, second and later occurrences refer to each weekday, not calendar weeks.
  Changes save immediately. Open a month to see its bookings and skips, or
  select a conflict date to jump to the overlapping bookings. One-off bookings
  do not replace recurring food automatically: confirm a skip on the recurring
  date. Skipped dates do not count toward the month's bookings.
- **Inboxes:** Review status sits beside the requester, organization or applicant
  name. Changing status does not send a reply or create a booking.
  On a donation request, the sidebar **Email requester** button opens
  your own email app with a summary of the request filled in. The dashboard
  **Inbox** widget lists new inquiries, donation requests and job applications
  with the same **Email** link on each row. Job applications have a **Review
  status** (New, Reviewed; applications from before Oct 31, 2026 start as
  Reviewed). A published job opening is visible immediately; its closing date
  alone does not hide it.

## Admin dashboard

Widgets use Payload's own widget card, `Pill`, `Button`, `Tabs`, `Tooltip`, document drawer and toasts; every read and status change runs as the signed-in user, so each role sees only what its access allows. The default office dashboard pairs **Needs attention** with **Inbox**, then **Menu tracking** with **Recents & pinned**, followed by schedules grouped by taproom. Bartenders and lead bartenders get Needs attention plus their assigned taprooms' menus and schedules. On narrow screens the pairs stack. Saved layouts keep their order and widths: use **Dashboard → Edit Dashboard → Add +** to add widgets, or reset the dashboard to get the new default.

- **Needs attention** — one row per thing to act on: draft lines due or overdue for cleaning (with **Mark cleaned**; admins see every location, lead bartenders their assigned ones), new inquiries, donation requests and job applications (count and oldest wait), and menus more than 2 items off target. Bartenders with several locations switch with tabs; the widget setting can pin one location. This replaces the old lines-cleaned banner.
- **Inbox** — new inquiries, donation requests and job applications in one list, oldest first, with tabs per kind. A name opens the record in a drawer; **Email** opens your mail app with a summary; **Mark contacted**, **Approve** or **Mark reviewed** changes status only (no email is sent). The widget setting can limit it to one kind; saved **Donation requests** widgets now show the Inbox limited to donation requests.
- **Menu tracking** — one card per draft/cans menu, worst miss first: items on the menu against its target, a status pill, a sparkline and the share of days on target over the last 90 days. Set the widget's view to **History chart** for the full step chart.
- **Schedule heatmap** — booking status per EST day, one location per widget: a green cell has food booked, a gray cell is open with no food, a hatched cell is closed (no weekly opening hours that day), and a dot is an event; a pale red cell with a red dot is an event with no food. 6 months at a time with ‹ › arrows to page back about 4 years and ahead about 18 months (recurring rules fill only the year they were set up for). A **Tonight** line lists today's bookings (or says closed / nothing booked and names the next booking), and a pill counts open nights without food in the next 4 weeks. Hover or focus a day for its details and click it to open that day's list. On phone-width cards the grid tightens and, if it still doesn't fit, scrolls sideways with the day labels pinned. Counts follow your read access.
- **Menu items** — compact, single-line beer/product rows in menu order, with ABV when available and promotions below the item. The heading (menu name · location) and the pencil button open the menu editor; each item opens its record. Hover an item for its full name/style/ABV. Long lists scroll inside the widget. Open **Dashboard → Edit Dashboard → Add + → Menu items**, then use the widget's edit button to choose a menu and **All menu items**, **Beers only**, or **Products only**. Add an instance for each menu you want to track; settings and widths are independent, including multiple views of the same menu. Save the widget settings, then **Save changes** on the dashboard to keep the layout. Menu and relationship reads follow the signed-in user's access; blank slots and unreadable items are omitted. No widgets are added to existing layouts automatically.

## Globals

- **Coming Soon Beers** — Drag releases into order. Pick a published beer or leave it blank to announce a style.
- **Food Recurring** — Choose a taproom and year. Vendor changes save immediately. Open a month under **Dates & skips** to skip or restore an individual date.
- **Content** — Edit the homepage and About page under **Website copy**. Open **Daily headings & error message** for the shorter labels. **Slack Channels** and **Distributor Import** have their own tabs.
- **SEO** — Set site defaults, then open **Pages** to override one URL at a time. Individual beers, taprooms and jobs have **Search & sharing** on their own records.

## Email

Payload sends email through Resend (`@payloadcms/email-resend`, configured in
`src/payload.config.ts`) from `Lolev App <app@lolev.beer>`, so `lolev.beer` must stay a
verified domain in Resend. Set `RESEND_API_KEY` in Vercel; without it (local
dev, CI) Payload's console adapter logs each email instead of sending it.

- **Admin password reset** — the `/admin` "Forgot password?" form emails a
  one-time link (valid 1 hour).
- **Private-event inquiry** — `lib/events/inquiry-email.ts` emails every field
  (start time, length, other dates, drinks, company, food plan included), one
  labeled line each, to `events@lolev.beer` with the subject
  "Event inquiry: name, event type, date, taproom" and Reply-To set to the
  visitor, so the first reply can carry a quote. It also sends the visitor a
  receipt with Reply-To `events@`. The receipt repeats only validated fields (taproom, date, headcount), never the
  visitor's free text.
- **Job application** — `lib/jobs/application-email.ts` emails the application
  to `jobs@lolev.beer` with Reply-To set to the applicant.
- **Donation requests** send no email. Staff reply with the **Email requester**
  button (`lib/donate/reply-mailto.ts`), a `mailto:` link that opens their own
  email app, so the thread stays in their inbox.

Form emails are best-effort and sent in `after()` (`lib/email/send.ts`): a
failed send is logged and never blocks the form or the Slack ping.

## Single sign-on for other apps

Staff can sign in to our other apps with their Lolev admin account. The app
sends them here, they sign in and click **Allow**, and the app gets a
short-lived token saying who they are. It is set up in `src/plugins/sso.ts` and
uses the OAuth server built into `@payloadcms/plugin-mcp` (authorization code
with PKCE). That plugin's MCP tools are switched off: `/api/mcp` only answers
with a 401. The Allow page is Payload's own and mentions "MCP tools"; none are
exposed.

Nothing can sign in until both env vars are set:

- `SSO_REDIRECT_URIS`: comma-separated callback URLs allowed to receive a
  sign-in, matched exactly (for example `https://staff.example.com/auth/callback`).
  Any other callback is refused with a 400.
- `SSO_TOKEN_SECRET`: signs the token. Share it with each app, and keep it
  separate from `PAYLOAD_SECRET`.

**Connecting an app:** follow
[Sign in with Lolev: connecting another app](docs/sso-for-other-apps.md). It
has the endpoints, each step of the sign-in, the token's contents, reference
code and a table of failures. In short, the app gets a 5-minute signed token
with the user's ID, email, name and roles, then runs its own session; the token
is not a Payload login and cannot call this site's API.

## Slack bot

`/lolevbeer menu` in Slack lists the menus with Edit buttons; the Edit modal
swaps/adds/removes beers. Submitting shows a "Publishing…" view and does the
write in the background (Slack discards a submit response slower than 3s), then
swaps the modal to a confirmation — or an error if the menu can't be published
(not published, has unpublished admin changes, or was edited since the modal
opened). Displays update via the revalidation hooks. The beer typeahead
excludes items already on the menu being edited, except a row's own current
pick so you can revert it. Handler: `src/app/api/slack/route.ts`.

`/lolevbeer events` and `/lolevbeer food` privately list the next 14 calendar
days, including today, across locations in Pittsburgh time. Both include
one-off and recurring schedules, honor excluded dates, and let matching one-off
entries override recurring ones. Replies include dates, available times, and
location names; events label private bookings. At most 20 entries are shown,
with an explicit overflow notice pointing to the admin panel.

Both commands require a linked site account and read **as that user**, without
the menu-editing gate. Bartenders and lead bartenders can see private events
across locations; other roles follow the Events and Recurring Events collection
rules. Event contact details are never included in Slack schedule summaries.
Food reads also follow collection access. No new Slack scopes or slash-command
registration are required.

`/lolevbeer invite` opens a form to create an admin account for a teammate:
pick them from a Slack member picker, set a name, roles, and (optionally)
locations. The account is created **as the inviter**, so Payload's own rules
decide — `Users.access.create` allows only admins and lead bartenders, and the
collection's `beforeChange` hook caps lead bartenders at creating bartenders
scoped to the inviter's own locations. A lead bartender who picks "Admin" gets
Payload's rejection back in the modal; that rule is never restated in the Slack
handler. The location picker only lists locations the inviter can grant and starts
with those selected. Menu access is location-scoped, so clearing the picker
produces a bartender who cannot edit any menu — it does not mean all
locations. Because the invitee is a
Slack member rather than a typed email, accounts can only be created for people
already in the workspace, the email is workspace-verified, and the new user is
linked (`slackUserId`) from the start. They get a DM with a one-time link to set
their password.

`/lolevbeer password` returns a one-time link to set a new admin password.
Payload's `forgotPassword` runs with `disableEmail: true` here, so the reset
token is delivered only over Slack, as an ephemeral message only the requester
can see (valid 1 hour, single use). It is
not gated by the menu allowlist, since it only ever acts on the caller's own
account — but it does require that account to be linked (below).

The "Forgot password?" form on the `/admin` login page emails the reset link
(see [Email](#email)) and also sends it as a Slack DM to the account's linked
`slackUserId` (`Users.auth.forgotPassword.generateEmailHTML`). Unlinked
accounts get the email only.

### Linking Slack accounts to site users

Users have a `slackUserId` field. The bot resolves a Slack request to a Payload
user by that field first, then falls back to matching the Slack profile email
against the user's email — and on a match it stores the ID, so accounts link
themselves the first time someone uses the bot. When the two addresses differ,
an admin sets the Slack member ID by hand on the user in the admin panel.

Menu reads/writes and schedule reads run **as that Payload user**, so roles and
location scoping are enforced by Payload itself rather than re-implemented in
the Slack handler. A user with no linked account gets a message explaining how
to link it. The identity always comes from Slack's verified profile, never from
an email typed into the command.

Slack app setup (one-time, at api.slack.com/apps):

Donation requests at `/donate`, job applications at `/jobs/[slug]`, and
private-event inquiries at `/private-events` notify staff via `chat.postMessage`.
Admins set each form's channel in Admin → Content → Slack Channels (`#name`
or a channel ID). A blank field uses `SLACK_DONATION_CHANNEL`, `SLACK_JOBS_CHANNEL`
or `SLACK_EVENT_INQUIRY_CHANNEL`, respectively, then `#events`. Only jobs also
fall back to the donation channel before `#events`.
**Private-event notifications include guest contact details and notes.** Choose
a channel restricted to the events team. An invalid or unreadable inquiry
channel stops the Slack post rather than sending the details elsewhere; check
the inbox row for the error. Invite the **Lolev Beer** bot to the channel, then
press **Send test** beside the field to confirm it can post there
(admins only; it tests the typed value, so save afterwards).
Inquiries land in Admin → Event Inquiries; they never create an Event. Show only
company-paid inquiries with Filters → "Company paying" is "Yes" (set when the
visitor fills in the optional company name). Each inquiry is
also emailed (see [Email](#email)).
Admin “Email guest” replies prefill `events@lolev.beer` in CC so the events team
can stay on the conversation.

The public inquiry stays on one page, grouped into event details, drinks/food,
and contact details. Related fields share rows on wider screens; on phones the
date and guest count still share a row and contact fields stack. **Guests** and
**Start time (Eastern)** are estimates for the quote; the start time is one list
of half-hour slots from 10am to 10pm, stored as `HH:MM`. The guest count is a
digits-only text field (a number field would change under a scroll wheel).
Length, taproom, occasion, drinks, and food plan are one-tap button rows; drinks
start on **Not sure**, and tapping a chosen occasion or food plan again clears
it. Taproom buttons drop the "Lolev " prefix to fit phones.
The flexible-date calendar shows one month on phones and three at desktop widths
(1024px and up), retaining picked dates during resizing and navigation. Choosing
an alternative as the preferred date removes it from the alternatives and their
count. The flexible-date switch uses a thin 1px outline for its off state.
Once the contact details scroll into view, **Send inquiry** sticks to the
bottom of the screen (CSS `sticky`, bounded by that last section) until the form
ends. All controls freeze while sending. A failed submission preserves the input,
reenables editing, and moves focus to the first invalid field; confirmation
repeats the submitted values and taproom, even if the header location changes,
and promises an email reply within 24 hours (the page FAQ says the same).
The events-page CTA requests availability, not an instant booking; the FAQ and
confirmation repeat that distinction.

1. **Create New App → From an app manifest** → pick the workspace → paste
   [`docs/slack-app-manifest.yml`](docs/slack-app-manifest.yml). That sets the
   scopes (`commands`, `users:read`, `users:read.email`, `chat:write`,
   `im:write`), the `/lolevbeer` command,
   and all three request URLs in one step. Update that file rather than the
   dashboard when any of them change, so the repo stays the source of truth.
2. **Install to Workspace.**
3. Set env vars: `SLACK_SIGNING_SECRET` (Basic Information → App Credentials)
   and `SLACK_BOT_TOKEN` (OAuth & Permissions → Bot User OAuth Token, `xoxb-…`),
   then redeploy — env changes don't reach existing deployments. There is no
   allowlist env var; see "Who can do what" below.
4. Link yourself: the bot only acts as a linked site user, so confirm your Slack
   profile email matches your admin account's email. If it doesn't, paste your
   Slack member ID (Slack profile → ⋮ → Copy member ID) into **Slack member ID**
   on your user. Everyone else can then be added with `/lolevbeer invite`.

Verify with `/lolevbeer password` first — it exercises identity resolution end
to end and proves the `users:read` + `users:read.email` scope pair is working.
A `missing_scope` error in the logs means one of the two wasn't granted — Slack
requires `users:read` to call `users.info` at all, and `users:read.email` only
adds the email field to the response.

Reset and menu links are built from `NEXT_PUBLIC_SITE_URL`, falling back to the
per-deployment `VERCEL_URL`. Set it to `https://lolev.beer` in production so
links point at the domain rather than a deployment hostname.

### Who can do what

Permissions come from the linked user's Payload roles, so staffing changes
happen in the admin panel and take effect immediately — no env var, no redeploy:

- **Edit menus** — admin, or a bartender/lead bartender at their assigned
  locations, in Slack exactly as in the admin panel (`Menus.access.update`).
  A bartender with no `locations` assigned can edit nothing.
- **Invite teammates** — admin or lead bartender, with lead bartenders limited
  to creating bartenders at their own locations (`Users.access.create` plus the
  collection's `beforeChange` hook).
- **Reset your own password** — anyone with a linked account.
- **Upcoming events and food** — anyone with a linked account, limited to
  content their Payload user may read. Bartenders and lead bartenders see
  private events at every location; contact details are omitted for everyone.
  Days are Pittsburgh calendar days, and food skips inactive locations, as on
  the public /food page.

Every request runs as the requester's Payload user, so these are the collections'
own rules rather than a copy kept in the Slack handler. Someone with no linked
account, or without the right role, gets a message saying so.

# New beer from a Label Lab file — design

Date: 2026-12-12 · Branch: `feat/beer-from-label`

## Why

Every new beer gets its can label made in Label Lab (`~/Repos/art-files`), which
saves a `.label` file. The beer's name, ABV, style, hops and UPC are already in
that file, and the UPC decides the beer's price tier. Today all of that is typed
into the beer admin again by hand. Importing the label removes the retyping and
sets the prices from the tier, so a new beer starts priced correctly.

## Goals

- A beer manager picks a `.label` file in the beer admin and gets a **draft** beer
  with name, ABV, style, hops, UPC, draft price and 4-pack price filled in.
- The beer screen shows which tier a UPC belongs to.

## Non-goals

- Changing existing beers. Most of today's prices don't match their tier
  (Grandar $16 vs tier 1's $14, Tides $17 vs tier 8's $29); they stay as they are.
- Label artwork. The `.label` holds WebP texture and mask images; the beer's
  texture tool (`LabelTextureGenerator`) takes print PDFs, and stays the way the
  3D can and beer image are made.
- The customer-facing description (not on the label).
- An admin screen or collection for tiers (decided: a fixed list in code).

## Anti-goals

- Overwriting or merging into an existing beer. A name that already exists stops
  the import.
- Guessing a style. No exact match stops the import.
- Publishing. The import only ever creates a draft.

## Tiers

Fixed list in code. "Glass" in the source sheet is the full-pour draft price.

| Tier | UPC | Series | Draft | 4-pack |
|---|---|---|---|---|
| 1 | 850051366040 | | $7 | $14 |
| 2 | 860009737631 | | $7 | $16 |
| 3 | 860009737617 | | $8 | $18 |
| 4 | 850051366156 | | $8 | $22 |
| 5 | 850051366170 | | $9 | $23 |
| 6 | 850051366224 | Mammals | $9 | $24 |
| 7 | 860009737655 | Dart frogs & minerals | $9 | $27 |
| 8 | 860009737600 | | $11 | $29 |

The existing `beforeChange` hook already derives half pour from draft price and
single can from 4-pack, so those follow.

## The `.label` file (observed, `amethyst.label`, formatVersion 3)

A zip. `label.json` at the root, plus `texture/`, `mask/` and `custom/` assets
(ignored here). Fields used, from `values`:

| Label key | Shape | Beer field |
|---|---|---|
| `name` | array of text runs, `[0].text` | `name` (as typed; the label's `uppercase` is display only) |
| `abv` | runs, `[0].text` = `"9"` | `abv` (number) |
| `styleLine` | runs, `[0].text` | `style`: exact, case-insensitive name match against the `styles` collection |
| `description` | runs; one with `header: true` and text `HOPS`, then one run per hop | `hops`: the runs after the HOPS header, joined `", "` |
| `barcode` | plain string | `upc` |

A key may be missing (Label Lab stores only edited values), so each is optional
in parsing; a missing name, ABV or style stops the import with a message naming it.

## Approaches

1. **Browser-side import in the admin (chosen).** A button in the beer admin
   opens a small form: the `.label` file and a glassware select (glassware is
   required on a beer and not on the label). The browser unzips the file, parses
   `label.json`, looks up the style and duplicates, and creates the draft through
   the REST API as the signed-in editor, then opens it. Follows the existing
   pattern of `LabelTextureGenerator`, which also runs in the admin browser and
   writes through REST, so collection `create` access decides who may import.
2. **Server endpoint that takes the upload.** Same result, but adds an endpoint,
   upload-size limits (the Amethyst file is 4.2 MB, near Vercel's 4.5 MB body
   limit) and its own access checks. Rejected: more code, and the size limit bites.
3. **CLI script.** Simple, but only usable by whoever has the repo. Rejected.

## Decided

- Tiers are a fixed list in code; a price change is a code edit and deploy.
- Unzip with `fflate` (new, small dependency); nothing installed reads zips.
- A UPC outside the eight still imports, with prices left blank and a note saying so.
- The beer edit screen shows the tier read-only next to the UPC, e.g.
  "Tier 7 · Dart frogs & minerals", derived from the list, no stored field.
- The draft is created with `_status: draft`; the editor reviews and publishes.

## Left to the builder

- Where exactly the button sits (beer list header or create view), following how
  the admin places similar actions.
- Whether a draft save with an empty required price is accepted by Payload 4
  for the unknown-UPC case; if not, stop that import with a message instead.
- Message wording.

# Fill a beer from its Label Lab file — design

Date: 2026-12-12 · Branch: `feat/beer-from-label`

> The fixed tier table below has since moved to [Pricing Tiers](../../site-reference.md#admin-editing).

## Why

Every beer's can label is made in Label Lab (`~/Repos/art-files`), which saves a
`.label` file. The beer's name, ABV, style, hops and UPC are already in that
file, and the UPC decides the beer's price tier. Today all of that is typed into
the beer admin again by hand. Reading the label removes the retyping and sets
prices and glassware from the tier, so a beer starts out priced correctly.

## Goals

- On the beer edit screen (new or existing beer), a beer manager picks a
  `.label` file and the open form is filled: name, ABV, style, hops, UPC, draft
  price, 4-pack price and glassware. Nothing is saved until they press Save.
- Before they save, they see a short list of the fields that changed
  (old value → new value).
- The beer screen shows which tier a UPC belongs to.

## Non-goals

- Creating beers. The fill works on whatever beer is open.
- Repricing beers in bulk. Only the beer being edited changes, and only when
  someone fills it from a label.
- The customer-facing description (not on the label).
- An admin screen or collection for tiers (decided: a fixed list in code).

## Anti-goals

- Saving anything on its own. The fill only changes the unsaved form.
- Guessing a style. No exact match leaves the style as it was and says so.

## Tiers

Fixed list in code. "Glass" in the source sheet is the full-pour draft price.

| Tier | UPC | Series | Draft | 4-pack | Glassware |
|---|---|---|---|---|---|
| 1 | 850051366040 | | $7 | $14 | Stein |
| 2 | 860009737631 | | $7 | $16 | Stein |
| 3 | 860009737617 | | $8 | $19 | Pint |
| 4 | 850051366156 | | $8 | $22 | UHA |
| 5 | 850051366170 | | $9 | $23 | UHA |
| 6 | 850051366224 | Mammals | $9 | $24 | UHA |
| 7 | 860009737655 | Dart frogs & minerals | $9 | $27 | UHA |
| 8 | 860009737600 | | $11 | $29 | UHA |

The existing `beforeChange` hook already derives half pour from draft
price and single can from 4-pack, so those follow on save.

A UPC outside the eight still fills the text fields; prices and glassware are
left as they are, and the change list says the UPC matched no tier.

## The `.label` file (observed, `amethyst.label`, formatVersion 3)

A zip. `label.json` at the root, plus `texture/`, `mask/` and `custom/` assets
(ignored). Fields used, from `values`:

| Label key | Shape | Beer field |
|---|---|---|
| `name` | array of text runs, one per printed line | `name`: the lines joined with spaces. A name typed all caps or all lowercase becomes Title Case ("BLUE AGATE" → "Blue Agate"), split on spaces only; a mixed-case name stays as typed. The label's `uppercase` is display only |
| `abv` | runs, text `"9"` | `abv` (number) |
| `styleLine` | runs, one per printed line | `style`: the lines joined with spaces, then an exact, case-insensitive name match against the `styles` collection |
| `description` | runs; one with `header: true` and text `HOPS`, then one run per hop | `hops`: the runs after the HOPS header, joined `", "` |
| `barcode` | plain string | `upc`, then tier lookup |

Run text can carry Label Lab's inline markers, `**bold**` and `_white ink_`. They are
dropped the way Label Lab prints them: a marker with no closing partner stays as typed.

Label Lab stores only edited values, so any key may be missing. A missing key
leaves that field as it is; the change list names what the label didn't have.
The barcode is the exception once masters are uploaded (below): a label that
keeps its master's barcode stores none and prints the master's default, so the
UPC, prices and glass are filled from the master the label names when that
master is uploaded.

## Approaches

1. **Fill the open form in the browser (chosen).** An admin field on the beer
   screen with a file picker. The browser unzips the file, parses `label.json`,
   looks up the style through the REST API as the signed-in editor, and sets the
   form's fields. Matches how `LabelTextureGenerator` already fills fields in the
   admin browser. No server code, and saving goes through the normal beer save,
   so collection access and hooks apply unchanged.
2. **Render labels on the site from the `.label`.** First rejected as large
   and fragile; now wanted (see "Images from the label" below), so it ships as
   a second plan after the fill.
3. **Server endpoint or CLI.** Adds upload limits (the Amethyst file is 4.2 MB,
   near Vercel's 4.5 MB body limit) or works only for whoever has the repo.
   Rejected.

## Decided

- Fill the open form; overwrite fields that already have values, and show the
  change list before save (user confirmed overwrite).
- Images come from the `.label` too, rendered on the site with Label Lab's own
  canvas renderer, as a second plan (user: "I want to be able to use existing
  .labels"; "art-files is mine, export drawPlate").
- Tiers are a fixed list in code, including glassware defaults: tiers 1–2 Stein,
  tier 3 Pint, tiers 4–8 UHA (user's).
- Unzip with `fflate`: it was only a transitive install and is now a direct
  dependency; nothing else installed reads zips.
- The beer screen shows the tier read-only next to the UPC, e.g.
  "Tier 7 · Dart frogs & minerals", derived from the list, no stored field.

## Images from the label (plan 2)

Existing `.label` files must work unchanged, so the site renders them itself.

- **Renderer.** Label Lab (`energee/art-files`, the user's) exports one
  function: label bytes + master bytes + font bytes → the art plate and the
  white-ink mask plate, drawn with `drawPlate`, the code behind Label Lab's
  live preview. No PDF is built or parsed; `pdfjs-dist` is not loaded on this
  route. The mask plate is always drawn: with no mask art it floods white ink
  and knocks the metallic elements back out, as Label Lab prints it.
- **Pipeline.** The two canvases go into the steps the PDF route already runs
  after rasterizing: the metalness threshold, then the can texture, beer image
  and menu sprite uploads. Same page extent (bleed included), same pixel
  budget (300 DPI, capped at 4 MP). The four files upload to Media when the
  render runs (not on save); the beer's fields point at them and save with the
  beer. A run goes on, and still applies, if the editor leaves Details & pricing
  to check the images: the field keeps its status per form and
  shows it again on return, a toast reports a run that ends meanwhile, and a
  newer pick, master choice or PDF run stops an older run. While a run is going
  the field says to wait before saving: a new beer saved early opens in a fresh
  form that the run can no longer reach.
- **Masters.** Only two master files exist (`lolev.master`, the anniversary
  master), but the Drive labels name eight master ids, most from older saves of
  `lolev.master`; the stored relative paths don't help on the web. Any number
  of masters are uploaded once in the admin. Once a label is picked, a master
  dropdown appears under the picker (user: "can we store multiple masters?
  make them selectable?"). When a master's id matches the one the label names,
  it is preselected and the render starts at once. Otherwise the newest upload
  is preselected, the field says no master matches, and nothing renders until
  the editor clicks "Render images" (choosing a master first only selects it).
  After a render, changing the master re-renders. The choice is not stored on
  the beer. A master is a zip holding `master.json`, or an old one that is the
  JSON itself. On Vercel the admin sends a master from the browser straight to
  Blob (the Blob adapter's client uploads, on for this collection only and for
  beer managers only), because one can pass Vercel's 4.5 MB request limit.
  Payload then gives the upload hook no bytes, so the hook reads the stored
  file back through the collection's file handler. A master over 50 MB is
  refused. Masters are always served as a download (`application/octet-stream`),
  since the collection has to accept files the browser gives no type.
- **Legacy labels.** 15 of the 64 Drive labels are pre-v3 (`config.json`).
  Label Lab's converter is not in the export, so for a pre-v3 label (and a v3
  label still carrying the legacy collab folders) the picker says "Open and
  save this label in Label Lab first", and fills nothing.
- **The PDF drop stays** until the new route has been used on real beers.
- **Check before relying on it:** Label Lab's preview and its PDF export are
  separate paths. Amethyst is rendered both ways and compared.

## Left to the builder

- Where the picker sits on the beer screen (top of Details & pricing is the natural spot).
- Message wording and the change list's look, using Payload UI primitives as
  `LabelTextureGenerator` does.

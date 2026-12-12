# Fill a beer from its Label Lab file — design

Date: 2026-12-12 · Branch: `feat/beer-from-label`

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
- Images from the `.label`. The file holds only the background texture and the
  metallic mask; Label Lab draws the name, text, logo and barcode on top when it
  renders. The 3D can tool (`LabelTextureGenerator`) needs the finished label,
  so images keep coming from Label Lab's art and mask PDF export, dropped into
  that tool on the same screen as today. Rendering labels on the site was
  considered and rejected (see Approaches).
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
| 1 | 850051366040 | | $7 | $14 | (none set) |
| 2 | 860009737631 | | $7 | $16 | (none set) |
| 3 | 860009737617 | | $8 | $18 | Pint |
| 4 | 850051366156 | | $8 | $22 | UHA |
| 5 | 850051366170 | | $9 | $23 | UHA |
| 6 | 850051366224 | Mammals | $9 | $24 | UHA |
| 7 | 860009737655 | Dart frogs & minerals | $9 | $27 | UHA |
| 8 | 860009737600 | | $11 | $29 | UHA |

Tiers 1 and 2 have no glassware default yet; the fill leaves glassware as it is
for them. The existing `beforeChange` hook already derives half pour from draft
price and single can from 4-pack, so those follow on save.

A UPC outside the eight still fills the text fields; prices and glassware are
left as they are, and the change list says the UPC matched no tier.

## The `.label` file (observed, `amethyst.label`, formatVersion 3)

A zip. `label.json` at the root, plus `texture/`, `mask/` and `custom/` assets
(ignored). Fields used, from `values`:

| Label key | Shape | Beer field |
|---|---|---|
| `name` | array of text runs, `[0].text` | `name` (as typed; the label's `uppercase` is display only) |
| `abv` | runs, `[0].text` = `"9"` | `abv` (number) |
| `styleLine` | runs, `[0].text` | `style`: exact, case-insensitive name match against the `styles` collection |
| `description` | runs; one with `header: true` and text `HOPS`, then one run per hop | `hops`: the runs after the HOPS header, joined `", "` |
| `barcode` | plain string | `upc`, then tier lookup |

Label Lab stores only edited values, so any key may be missing. A missing key
leaves that field as it is; the change list names what the label didn't have.

## Approaches

1. **Fill the open form in the browser (chosen).** An admin field on the beer
   screen with a file picker. The browser unzips the file, parses `label.json`,
   looks up the style through the REST API as the signed-in editor, and sets the
   form's fields. Matches how `LabelTextureGenerator` already fills fields in the
   admin browser. No server code, and saving goes through the normal beer save,
   so collection access and hooks apply unchanged.
2. **Render labels on the site from the `.label`.** One file would give text and
   images, but it brings Label Lab's renderer (text layout, fonts, metallic
   layer) into the site and couples every Label Lab change to the beer screen.
   Rejected: large, and fragile.
3. **Server endpoint or CLI.** Adds upload limits (the Amethyst file is 4.2 MB,
   near Vercel's 4.5 MB body limit) or works only for whoever has the repo.
   Rejected.

## Decided

- Fill the open form; overwrite fields that already have values, and show the
  change list before save. (My call; the user can switch to fill-blanks-only.)
- Images stay on the PDF route. (My call, from the two options offered.)
- Tiers are a fixed list in code, including glassware defaults: tier 3 Pint,
  tiers 4–8 UHA (user's).
- Unzip with `fflate` (new, small dependency); nothing installed reads zips.
- The beer screen shows the tier read-only next to the UPC, e.g.
  "Tier 7 · Dart frogs & minerals", derived from the list, no stored field.

## Left to the builder

- Where the picker sits on the beer screen (top of Details is the natural spot).
- Message wording and the change list's look, using Payload UI primitives as
  `LabelTextureGenerator` does.

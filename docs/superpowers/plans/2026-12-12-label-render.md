# Render Beer Images from a `.label` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Picking a `.label` on the beer screen also produces the can texture, metalness map, beer image and menu sprite, using Label Lab's own canvas renderer, with no PDF step.

**Architecture:** Label Lab (`~/Repos/art-files`) gains one browser entry point, `renderLabelPlates`, built into a single ESM bundle. The site commits that bundle plus the font files, renders the two plates in the admin browser, and feeds them into the steps `processLabelPdfs` already runs after rasterizing. Masters are uploaded once into a new upload collection and matched by id.

**Tech Stack:** Label Lab (TypeScript, Vite library build, vitest + happy-dom); site (Next, Payload 4 beta, vitest jsdom).

**Spec:** `docs/superpowers/specs/2026-12-12-beer-from-label-design.md`, section "Images from the label (plan 2)". Plan 1 (`2026-12-12-beer-from-label.md`, text and prices) ships first and does not depend on this plan.

## Global Constraints

- art-files work happens in a new worktree from `origin/main`, branch `feat/render-export`. Never the main checkout (another session's branch) or `.agents/worktrees/main`.
- Site work happens in `/Users/tedslesinski/Repos/site/.claude/worktrees/label-render`, branch `feat/label-render`, stacked on `feat/beer-from-label` (PR #409); its PR targets `feat/beer-from-label`.
- art-files rules (`.agents/AGENTS.md`): tests live under `tests/` only (vitest `test.dir`); validate with `npm test`, `npx tsc --noEmit`, `npm run lint`, `npx knip@6.38.0`; commit subjects are capitalized (`Refactor: …`, `Feat: …`), no attribution trailers; binary-impacting diffs (anything under `src/`) add a user-facing bullet under `## [Unreleased]` in `CHANGELOG.md`, no version bump, and pass `node scripts/check-release.mjs origin/main`; never `git stash`; never merge.
- Page extent includes bleed; pixel budget is 300 DPI capped at 4,000,000 px (the PDF route's `DPI` and `MAX_AREA`).
- Metalness threshold unchanged: `max > 180 && sat < 0.15 → 255`.
- REST calls from the admin use `credentials: 'include'`; any Local API call states `overrideAccess`.
- The PDF drop on `LabelTextureGenerator` stays.

## Decision this plan assumes (confirm)

**How the site gets the renderer: a committed bundle.** art-files is private, has no build output, and a git or GitHub Packages dependency would need a token in Vercel. Instead `npm run build:render` in art-files writes `dist-render/label-render.js` (+ `.d.ts`), and the site commits a copy under `vendor/label-render/` with the art-files commit it came from. Updating means re-running one copy script.

## Review Focus

1. A label whose `masterId` matches no uploaded master: the dropdown preselects the newest master and says "No master matches this label"; picking another re-renders.
2. A pre-v3 label (`config.json`, 15 of 64 in Drive): either renders through Label Lab's converter, or says "Open and save this label in Label Lab first". Never a blank plate.
3. A label with no mask: the metalness map is all black (matte), as with no mask PDF today.
4. A label using Barlow Condensed for some layer: that family's faces load before drawing (missing faces measure wrong silently).
5. Fonts not yet loaded when `drawPlate` runs: the entry awaits `FontFace.load()` for every family the label uses.

---

### Task 1 (art-files): Node-safe font names

**Files:**
- Modify: `src/fontCatalog.ts` (add `FACE_WEIGHT`, `labelFontCss`)
- Modify: `src/fonts.ts`, `src/canvas/draw.ts` (import them from `fontCatalog`; `fonts.ts` re-exports for existing callers)
- Modify: `src/fontImport.ts` (use `FACE_WEIGHT` instead of its private `FACE_WEIGHTS` copy)
- Test: `tests/font-catalog.test.ts`

- [ ] Write a failing test: `labelFontCss("barlow-condensed") === "LabelFont-barlow-condensed"` and `FACE_WEIGHT.semibold === 600`, imported from `fontCatalog`.
- [ ] Move the two constants; `draw.ts` no longer imports `fonts.ts`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npx knip@6.38.0` pass; `grep -n "fonts\"" src/canvas/draw.ts` prints nothing.
- [ ] Commit: `Refactor: draw.ts takes font names from fontCatalog, not the ?url loader` (behaviour-neutral; no CHANGELOG bullet unless check-release demands one)

### Task 2 (art-files): `renderLabelPlates`

**Files:**
- Create: `src/render/plates.ts`
- Test: `tests/render-plates.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FontBytes = Record<FontFamilyId, { regular: Uint8Array; semibold: Uint8Array; bold: Uint8Array }>;
  export async function renderLabelPlates(input: {
    label: Uint8Array;            // .label bytes
    master: Uint8Array;           // the chosen .master
    fonts: FontBytes;
    maxArea: number;              // pixel budget for each plate
  }): Promise<{ art: OffscreenCanvas; mask: OffscreenCanvas | null }>;
  export function labelMasterId(label: Uint8Array): string | undefined;
  ```

- [ ] Write failing tests with happy-dom fakes (as `tests/canvas-draw.test.ts` does): a fixture label + `masters/lolev.master` → two plates whose width/height ratio equals `PAGE.w / PAGE.h`; a label rendered against a master with a different id still renders (the site chooses, the renderer doesn't check); no mask asset → `mask` null; a `config.json` label → throws `"Open and save this label in Label Lab first"` unless the legacy step below finds the converter is cheap to include.
- [ ] Implement by following `scripts/generate-lib.ts` `buildLabel` (lines ~476–590): `unpackLabel` + `unpackMaster`, `setBleed(master.physical.bleedIn)`, page-art overrides as `buildLabel` sets them, `resolveLayers`, register faces with `FontFace` from `fonts` under `labelFontCss`, measure with an unkerned canvas (as `fonts.ts` `loadLabelFaces`), `planLayers(..., { output: true })`, decode assets with `createImageBitmap`, then `drawPlate(ctx, plan, assets, "art" | "mask", labelFontCss(family))`. Size: `scale = min(300/72, sqrt(maxArea / (PAGE.w*PAGE.h)))`.
- [ ] Legacy: if `convertConfigV1` pulls in nothing beyond `src/model`, support it; otherwise keep the throw.
- [ ] `npm test`, `npx tsc --noEmit`, lint pass (knip may flag `src/render/plates.ts` as unused until Task 3 adds the entry; note it). Commit: `Feat: renderLabelPlates, a browser entry point that draws both plates from a .label`

### Task 3 (art-files): bundle

**Files:**
- Create: `vite.render.config.ts`; Modify: `package.json` (script `build:render`), `knip.json` (entries for `src/render/plates.ts`, `vite.render.config.ts`, the i18n stub), `.gitignore` (`dist-render/`), `CHANGELOG.md` (`## [Unreleased]` bullet if check-release requires one)
- Test: `tests/render-bundle.test.ts`

- [ ] Write a failing test that reads `dist-render/label-render.js` and asserts it contains none of `react`, `three`, `@tauri-apps`, `i18next`, `?url`.
- [ ] Vite library build of `src/render/plates.ts`, ESM, one file, `@/i18n` aliased to a passthrough `t` stub, `.d.ts` emitted.
- [ ] `npm run build:render && npm test`, `npx tsc --noEmit`, lint, `npx knip@6.38.0`, `node scripts/check-release.mjs origin/main` pass; note the bundle size in the commit message.
- [ ] Commit, push, open a PR in art-files (never merge it).

### Task 4 (site): vendor the bundle and fonts

**Files:**
- Create: `vendor/label-render/label-render.js`, `label-render.d.ts`, `SOURCE` (art-files commit); `public/label-fonts/*.ttf` (6 files); `scripts/vendor-label-render.sh`
- Test: `tests/int/label-render-vendor.int.spec.ts`

- [ ] Failing test: `SOURCE` holds a 40-char sha; every TTF named in the bundle's font catalog exists in `public/label-fonts`.
- [ ] Script copies from `~/Repos/art-files/dist-render` and `src/assets/fonts`, writes `SOURCE`.
- [ ] `pnpm vitest run tests/int/label-render-vendor.int.spec.ts`, `tsc --noEmit` pass. Commit.

### Task 5 (site): masters collection

**Files:**
- Create: `src/collections/LabelMasters.ts` (upload, `.master` only; fields `masterId`, `name` read from the zip in a `beforeChange` hook; access: beer managers and admins)
- Modify: `src/payload.config.ts`, the admin layout snapshot
- Test: `tests/int/label-masters.int.spec.ts`

- [ ] Failing test: uploading `lolev.master` stores `masterId` `master-5cacac0b-e04a-46eb-8970-16c3b958358b` and name `Lolev`; a non-master zip is rejected with "This isn't a Label Lab master".
- [ ] Implement; read `master.json` with `fflate` (added in plan 1). Run `pnpm generate:types`, `pnpm generate:importmap`, update the layout snapshot.
- [ ] Tests and `tsc --noEmit` pass. Commit. Note for the PR: needs a prod build to create the collection (local dev shares the prod DB).

### Task 6 (site): render from the label in the texture tool

**Files:**
- Modify: `src/components/admin/pdf-label-textures.ts` (split out `metalnessFrom(art, mask)`, which `processLabelPdfs` then calls)
- Modify: `src/components/admin/LabelFill.tsx` (plan 1's picker: after filling text, render plates and hand them to the generator's upload step)
- Test: `tests/int/label-textures.int.spec.ts`

- [ ] Failing test: `metalnessFrom` on a 2×1 mask (one white, one `#009CD7` pixel) gives 255 then 0; with `mask` null, all black.
- [ ] Split the function; `processLabelPdfs` behaviour unchanged (existing `label-texture-generator` test still passes).
- [ ] Failing test for `defaultMaster(masters, labelMasterId)`: returns the id match, else the first (newest); empty list → null and the picker says "Upload a master first".
- [ ] In the picker: fetch masters (`GET /api/label-masters?sort=-createdAt&depth=0`, credentials include) into a `SelectInput` from `@payloadcms/ui`, preselected with `defaultMaster` (label shows "Matches this label" or "No master matches this label"); changing it re-renders. Fetch fonts from `/label-fonts/`, dynamic-import the bundle, call `renderLabelPlates`, convert the OffscreenCanvases, run `metalnessFrom`, then the existing upload path (base, metalness, still, sprite). Add "Images rendered with master *Lolev*" to the change list.
- [ ] Tests, `tsc --noEmit`, lint pass. Commit.

### Task 7: Parity check and preview test

- [ ] Run Amethyst through both routes: `npm run generate -- --two-file` → existing PDF route, and the new picker. Diff the base and metalness PNGs (pixel difference image + percentage). Under ~1% differing pixels, concentrated on glyph edges, is a pass; anything structural (missing text, shifted layout, wrong mask) blocks merge.
- [ ] On the Vercel preview: upload both masters, fill one Lolev beer and one anniversary beer (anniversary preselects itself), switch one to the other master and see it re-render, check the can and menu images.
- [ ] Report results to the user before merging either PR.

## Parallelism

Tasks 1→2→3 are sequential in art-files. Task 5 can run alongside 1–3 in principle; run sequentially (one implementer at a time). Task 4 needs 3; Task 6 needs 4, 5 and plan 1's `LabelFill`; Task 7 needs everything.

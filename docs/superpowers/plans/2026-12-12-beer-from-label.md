# Fill a beer from its Label Lab file — Implementation Plan

> The fixed tier table below has since moved to [Pricing Tiers](../../site-reference.md#admin-editing).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the beer edit screen, picking a `.label` file fills the unsaved form (name, ABV, style, hops, UPC, draft price, 4-pack price, glassware) and lists what changed; the UPC field shows its tier.

**Architecture:** Two pure modules (`lib/beers/tiers.ts`, `lib/beers/label-file.ts`) hold the tier table, the `.label` parser and the fill plan; two small admin client components use them through `useField`, the same way `UntappdFetcher` and `DirectionsUrlMap` do. No server code: the style lookup is a REST read as the signed-in editor, and saving is the normal beer save.

**Tech Stack:** Payload 4 beta admin (`@payloadcms/ui`), React client components, `fflate` `unzipSync` for the zip, vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-12-beer-from-label-design.md`

**Worktree / branch:** `/Users/tedslesinski/Repos/site/.claude/worktrees/beer-from-label`, `feat/beer-from-label`. Run every command there. `git commit` in this worktree must run outside the sandbox (its git folder is read-only inside).

## Global Constraints

- Never save the document. The fill only calls `setValue` on form fields.
- No Payload Local API calls, so no `overrideAccess` anywhere. The style lookup is `fetch('/api/styles?…', { credentials: 'include' })`, running as the editor.
- Tier table, verbatim from the spec (UPC → draft / 4-pack / glass, series):
  1 `850051366040` $7 / $14 / stein · 2 `860009737631` $7 / $16 / stein · 3 `860009737617` $8 / $19 / pint · 4 `850051366156` $8 / $22 / uha · 5 `850051366170` $9 / $23 / uha · 6 `850051366224` $9 / $24 / uha, "Mammals" · 7 `860009737655` $9 / $27 / uha, "Dart frogs & minerals" · 8 `860009737600` $11 / $29 / uha.
- Glass values are the beer `glass` select values: `'pint' | 'stein' | 'teku' | 'uha'`.
- Images are out of scope: the fill ignores `texture/`, `mask/` and `custom/` in the zip.
- `fflate` is added as a direct dependency at `^0.8.3` (already in the install tree transitively).
- Every new file starts with a module comment saying what it is for. README "Admin editing → Beer and menus" gets one sentence on the fill and the tier note.
- Before each commit: `pnpm vitest run <the task's test>` green, `pnpm type-check` clean, `pnpm lint` clean.
- Commit messages: conventional style, no co-author lines.

## Review Focus

1. **A file that isn't a label** (a `.master`, a renamed PDF, a corrupt zip): the editor expects "This isn't a Label Lab file" and an untouched form. Tests in Tasks 2 and 3.
2. **Picking the same label twice**: expect "The beer already matches this label" and no field changes. Test in Task 2.
3. **The style lookup fails** (network error or a non-OK response): the other fields still fill, and a note says the style wasn't set. Test in Task 3.
4. **ABV written as text** ("9.0%", "ABV 9") or as nonsense ("tbd"): the first two parse to 9; the last leaves ABV alone with a note. Test in Task 2.
5. **A UPC with stray spaces** from the label or typed into the field: tier lookup trims first. Test in Task 1.

---

### Task 1: Tier table and the tier note under UPC

**Files:**
- Create: `lib/beers/tiers.ts`
- Create: `src/components/admin/UpcTier.tsx`
- Modify: `src/collections/Beers.ts` (the `upc` field, ~line 440: add `admin.components.afterInput: ['@/src/components/admin/UpcTier#UpcTier']`)
- Modify: `src/app/(payload)/admin/importMap.js` (via `pnpm generate:importmap`)
- Modify: `package.json`, `pnpm-lock.yaml` (`pnpm add fflate@^0.8.3`, used in Task 2; added here so the worktree's first install covers both)
- Test: `tests/int/beer-tiers.int.spec.tsx`

**Interfaces:**
- Produces: `type Glass = 'pint' | 'stein' | 'teku' | 'uha'`; `interface Tier { tier: number; upc: string; series?: string; draftPrice: number; fourPack: number; glass: Glass }`; `const TIERS: readonly Tier[]`; `function tierForUpc(upc: string | null | undefined): Tier | undefined`; `function tierLabel(tier: Tier): string`; component `UpcTier({ path }: { path: string })`.

- [ ] **Step 1: Set up the worktree**

Run: `pnpm install && pnpm add fflate@^0.8.3`
Expected: install completes; `package.json` lists `"fflate": "^0.8.3"`.

- [ ] **Step 2: Write the failing tests** in `tests/int/beer-tiers.int.spec.tsx`

```ts
it('maps each of the eight UPCs to its tier', () => {
  expect(TIERS).toHaveLength(8)
  expect(tierForUpc('860009737655')).toMatchObject({ tier: 7, draftPrice: 9, fourPack: 27, glass: 'uha', series: 'Dart frogs & minerals' })
  expect(tierForUpc('850051366040')).toMatchObject({ tier: 1, draftPrice: 7, fourPack: 14, glass: 'stein' })
  expect(tierForUpc('860009737617')).toMatchObject({ tier: 3, glass: 'pint' })
  expect(tierForUpc('860009737600')).toMatchObject({ tier: 8, draftPrice: 11, fourPack: 29 })
})
it('trims before looking up and misses cleanly', () => {
  expect(tierForUpc(' 860009737655 ')?.tier).toBe(7)
  expect(tierForUpc('850051366095')).toBeUndefined()
  expect(tierForUpc('')).toBeUndefined()
  expect(tierForUpc(undefined)).toBeUndefined()
})
it('labels a tier with its series when it has one', () => {
  expect(tierLabel(tierForUpc('860009737655')!)).toBe('Tier 7 · Dart frogs & minerals')
  expect(tierLabel(tierForUpc('850051366040')!)).toBe('Tier 1')
})
it('UpcTier shows the tier, a miss, or nothing', () => {
  // mock @payloadcms/ui useField as tests/int/label-texture-generator.int.spec.tsx does
  // value '860009737655' → text 'Tier 7 · Dart frogs & minerals · $9 draft · $27 4-pack'
  // value '123'          → text 'No price tier uses this UPC'
  // value ''             → renders nothing (container empty)
})
```

- [ ] **Step 3: Run to verify they fail**

Run: `pnpm vitest run tests/int/beer-tiers.int.spec.tsx`
Expected: FAIL, cannot resolve `@/lib/beers/tiers`.

- [ ] **Step 4: Implement `lib/beers/tiers.ts` and `src/components/admin/UpcTier.tsx`**

`TIERS` is the Global Constraints table as a literal. `UpcTier` follows `DirectionsUrlMap`: `useField<string>({ path })`, a `<p>` with the same `NOTE` margin; the miss text is plain (not `role="alert"`), since an old UPC on an existing beer is normal. Register it on `upc` as `afterInput`, then run `pnpm generate:importmap`.

- [ ] **Step 5: Run the tests and the layout snapshot**

Run: `pnpm vitest run tests/int/beer-tiers.int.spec.tsx tests/int/admin-collection-layout.int.spec.ts`
Expected: both PASS. If the layout snapshot fails, its diff must show only the `upc` field's admin component; update with `-u` only in that case.

- [ ] **Step 6: Commit**

```bash
git add lib/beers/tiers.ts src/components/admin/UpcTier.tsx src/collections/Beers.ts "src/app/(payload)/admin/importMap.js" package.json pnpm-lock.yaml tests/int/beer-tiers.int.spec.tsx tests/int/__snapshots__
git commit -m "feat(admin): show a beer's price tier under its UPC"
```

### Task 2: Read a `.label` file and plan the fill

**Files:**
- Create: `lib/beers/label-file.ts`
- Create: `tests/int/fixtures/amethyst-label.json` (the `label.json` from the spec's `amethyst.label`: `formatVersion` 3, values `name`, `barcode`, `abv`, `styleLine`, `description` as observed)
- Test: `tests/int/label-file.int.spec.ts`

**Interfaces:**
- Consumes: `tierForUpc`, `Glass` from Task 1.
- Produces:
  - `interface LabelValues { name?: string; abv?: number; style?: string; hops?: string; upc?: string; notes: string[] }`
  - `function readLabelFile(bytes: Uint8Array): LabelValues`: throws `Error("This isn't a Label Lab file")` when the bytes aren't a zip or hold no `label.json` with a `values` object.
  - `type FillPath = 'name' | 'abv' | 'style' | 'hops' | 'upc' | 'draftPrice' | 'fourPack' | 'glass'`
  - `interface FieldChange { path: FillPath; label: string; from: string; to: string; value: string | number }`
  - `function planLabelFill(label: LabelValues, current: Partial<Record<FillPath, unknown>>, style: { id: string; name: string } | null): { changes: FieldChange[]; notes: string[] }`

- [ ] **Step 1: Write the failing tests** (build zips in the test with `zipSync` from `fflate`)

```ts
it('reads the Amethyst label', () => {
  expect(readLabelFile(zip({ 'label.json': fixture }))).toEqual({
    name: 'Amethyst', abv: 9, style: 'Ultra Hopped Ale', upc: '860009737655',
    hops: 'Freestyle Riwaka, Eggers Nelson Sauvin, Freestyle NZ Cascade, Freestyle Southern Cross, Nectaron SubZero Hop Kief, Riwaka Cold-Pressed Hop Juice',
    notes: [],
  })
})
it('refuses what is not a label', () => {
  expect(() => readLabelFile(zip({ 'master.json': '{}' }))).toThrow("This isn't a Label Lab file")
  expect(() => readLabelFile(new TextEncoder().encode('%PDF-1.7'))).toThrow("This isn't a Label Lab file")
})
it('parses ABV text and notes what it cannot read', () => {
  expect(readLabelFile(zipWith({ abv: '9.0%' })).abv).toBe(9)
  expect(readLabelFile(zipWith({ abv: 'ABV 9' })).abv).toBe(9)
  const bad = readLabelFile(zipWith({ abv: 'tbd' }))
  expect(bad.abv).toBeUndefined()
  expect(bad.notes).toContain('The label\'s ABV "tbd" is not a number')
})
it('leaves hops out with no HOPS heading, and stops at the next heading', () => {
  // description runs [HOPS(header), A, B, MALT(header), C] → hops 'A, B'
  // description runs with no header → hops undefined
})
it('plans every field for a blank beer, with tier prices and glass', () => {
  const { changes } = planLabelFill(amethyst, {}, { id: 'style-uha', name: 'Ultra Hopped Ale' })
  expect(Object.fromEntries(changes.map((c) => [c.path, c.value]))).toEqual({
    name: 'Amethyst', abv: 9, style: 'style-uha', hops: amethyst.hops, upc: '860009737655',
    draftPrice: 9, fourPack: 27, glass: 'uha',
  })
})
it('overwrites differing values and skips equal ones', () => {
  const { changes } = planLabelFill(amethyst, { name: 'Amethyst', draftPrice: 8 }, null)
  expect(changes.find((c) => c.path === 'draftPrice')).toMatchObject({ from: '$8', to: '$9' })
  expect(changes.some((c) => c.path === 'name')).toBe(false)
})
it('says so when the beer already matches', () => {
  const all = { name: 'Amethyst', abv: 9, style: 'style-uha', hops: amethyst.hops, upc: '860009737655', draftPrice: 9, fourPack: 27, glass: 'uha' }
  expect(planLabelFill(amethyst, all, { id: 'style-uha', name: 'Ultra Hopped Ale' })).toEqual({ changes: [], notes: ['The beer already matches this label'] })
})
it('notes a missing style match and an unknown UPC, keeping prices and glass', () => {
  const r = planLabelFill({ ...amethyst, upc: '123' }, {}, null)
  expect(r.notes).toEqual([
    'No style is named "Ultra Hopped Ale", so the style was not changed',
    'UPC 123 matches no price tier, so prices and glassware were not changed',
  ])
  expect(r.changes.map((c) => c.path)).not.toContain('draftPrice')
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run tests/int/label-file.int.spec.ts`
Expected: FAIL, cannot resolve `@/lib/beers/label-file`.

- [ ] **Step 3: Implement `lib/beers/label-file.ts`**

`unzipSync(bytes, { filter: (f) => f.name === 'label.json' })` inside try/catch (a non-zip throws; rethrow as the not-a-label error), then `JSON.parse(strFromU8(...))`. A text value is `values[key]` as an array of runs; take `[0].text`, trimmed, empty → absent. `barcode` is a plain string. ABV: first match of `/\d+(\.\d+)?/` in the text. Hops: runs after the run whose `header` is true and whose text is `HOPS` (case-insensitive), up to the next `header` run, joined `', '`. `planLabelFill` compares as strings after `String(...)`; money `from`/`to` render as `$9`; glass renders as `Pint`, `Stein`, `UHA`; a style change shows `to` as the style name and `from` as `''`. A missing label key adds a note (`'The label has no ABV'`) and leaves that field out.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm vitest run tests/int/label-file.int.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/beers/label-file.ts tests/int/label-file.int.spec.ts tests/int/fixtures/amethyst-label.json
git commit -m "feat(beers): read Label Lab files and plan a beer fill from them"
```

### Task 3: "Fill from label" on the beer screen

**Files:**
- Create: `src/components/admin/LabelFill.tsx`
- Modify: `src/collections/Beers.ts` (Details tab, first field: `{ name: 'labelFill', type: 'ui', admin: { components: { Field: '@/src/components/admin/LabelFill#LabelFill' } } }`)
- Modify: `src/app/(payload)/admin/importMap.js` (via `pnpm generate:importmap`)
- Modify: `README.md` ("Admin editing", Beer and menus bullet: one sentence on Fill from label and the tier note)
- Test: `tests/int/label-fill.int.spec.tsx`

**Interfaces:**
- Consumes: `readLabelFile`, `planLabelFill`, `FillPath`, `FieldChange` from Task 2.
- Produces: component `LabelFill()`.

- [ ] **Step 1: Write the failing tests** (mock `@payloadcms/ui` as `label-texture-generator.int.spec.tsx` does, with a `useField` returning per-path values and spy setters; stub `fetch` for `/api/styles`)

```ts
it('fills the form from a label and lists the changes', async () => {
  // styles fetch → { docs: [{ id: 'style-uha', name: 'Ultra Hopped Ale' }] }
  // pick a File built from zipSync({ 'label.json': fixture })
  await waitFor(() => expect(setters.fourPack).toHaveBeenCalledWith(27))
  expect(setters.style).toHaveBeenCalledWith('style-uha')
  expect(setters.glass).toHaveBeenCalledWith('uha')
  expect(screen.getByText(/4-pack/)).toHaveTextContent('$27')
  expect(screen.getByText(/Not saved yet/)).toBeTruthy()
})
it('still fills the rest when the style lookup fails', async () => {
  // fetch rejects
  await waitFor(() => expect(setters.name).toHaveBeenCalledWith('Amethyst'))
  expect(setters.style).not.toHaveBeenCalled()
  expect(screen.getByText(/style was not changed/)).toBeTruthy()
})
it('shows an error and changes nothing for a file that is not a label', async () => {
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("This isn't a Label Lab file"))
  Object.values(setters).forEach((s) => expect(s).not.toHaveBeenCalled())
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run tests/int/label-fill.int.spec.tsx`
Expected: FAIL, cannot resolve `@/src/components/admin/LabelFill`.

- [ ] **Step 3: Implement `src/components/admin/LabelFill.tsx`**

One `useField` per `FillPath`. A file input accepting `.label` (a `<label>` plus `<input type="file">`, keyboard reachable). On pick: `readLabelFile(new Uint8Array(await file.arrayBuffer()))`; if it has a style, `GET /api/styles?where[name][like]=<style>&depth=0&limit=20` with `credentials: 'include'` and take the doc whose name equals it case-insensitively (any failure → `null`); `planLabelFill`; call each change's setter with `change.value`. Render the changes as a list (`label: from → to`, or `label: to` when `from` is empty), the notes, and "Not saved yet: review, then Save." Errors go in a `role="alert"` element. Use Payload's `FieldLabel`, `FieldDescription` and `Banner` as `LabelTextureGenerator` does. Register the field, run `pnpm generate:importmap`, add the README sentence.

- [ ] **Step 4: Run the tests and the layout snapshot**

Run: `pnpm vitest run tests/int/label-fill.int.spec.tsx tests/int/admin-collection-layout.int.spec.ts`
Expected: PASS; a layout snapshot diff may only add the `labelFill` ui field (update with `-u` only then).

- [ ] **Step 5: Full checks**

Run: `pnpm test && pnpm type-check && pnpm lint`
Expected: all pass, zero type errors, zero lint errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/admin/LabelFill.tsx src/collections/Beers.ts "src/app/(payload)/admin/importMap.js" README.md tests/int/label-fill.int.spec.tsx tests/int/__snapshots__
git commit -m "feat(admin): fill a beer from its Label Lab file"
```

### Task 4: Try it in the real admin

No code. Local dev shares the prod database, so check on the Vercel preview for the pushed branch, or on a throwaway local Mongo (memory note "Local dev server workaround").

- [ ] **Step 1:** Push the branch and open a draft PR (only once the user asks to push).
- [ ] **Step 2:** On a new, unsaved beer in the preview admin, pick `amethyst.label`. Expected: name Amethyst, ABV 9, style Ultra Hopped Ale, the six hops, UPC 860009737655, $9 draft, $27 4-pack, glass UHA, and "Tier 7 · Dart frogs & minerals · $9 draft · $27 4-pack" under UPC. Leave without saving.

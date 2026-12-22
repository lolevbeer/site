/**
 * Reading a Label Lab `.label` file (a zip holding `label.json`) and planning
 * which beer form fields a fill from it would change.
 */
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/amethyst-label.json'
import { amethystTier } from './fixtures/pricing-tiers'
import {
  planLabelFill,
  readLabelFile,
  readMasterFile,
  type LabelValues,
} from '@/lib/beers/label-file'

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))

/** The Amethyst label with some of its values replaced. */
const zipWith = (values: Record<string, unknown>) =>
  zip({
    'label.json': JSON.stringify({ ...fixture, values: { ...fixture.values, ...values } }),
  })

const run = (text: string, header = false) => ({ text, ...(header ? { header: true } : {}) })

const amethyst: LabelValues = {
  name: 'Amethyst',
  abv: 9,
  style: 'Ultra Hopped Ale',
  upc: '860009737655',
  hops: 'Freestyle Riwaka, Eggers Nelson Sauvin, Freestyle NZ Cascade, Freestyle Southern Cross, Nectaron SubZero Hop Kief, Riwaka Cold-Pressed Hop Juice',
  notes: [],
}
const uha = { id: 'style-uha', name: 'Ultra Hopped Ale' }

describe('readLabelFile', () => {
  it('reads the Amethyst label', () => {
    expect(readLabelFile(zip({ 'label.json': JSON.stringify(fixture) }))).toEqual(amethyst)
  })

  it('refuses a label.json that inflates past 1 MB', () => {
    // Repetitive text compresses to a few KB, so the zip stays small.
    const padding = 'a'.repeat(1_100_000)
    const bytes = zipWith({ padding })
    expect(bytes.length).toBeLessThan(10_000)
    expect(() => readLabelFile(bytes)).toThrow("This isn't a Label Lab file")
  })

  it('refuses what is not a label', () => {
    expect(() => readLabelFile(zip({ 'master.json': '{}' }))).toThrow("This isn't a Label Lab file")
    expect(() => readLabelFile(new TextEncoder().encode('%PDF-1.7'))).toThrow(
      "This isn't a Label Lab file",
    )
    expect(() => readLabelFile(zip({ 'label.json': 'not json' }))).toThrow(
      "This isn't a Label Lab file",
    )
    expect(() => readLabelFile(zip({ 'label.json': '{"formatVersion":3}' }))).toThrow(
      "This isn't a Label Lab file",
    )
  })

  it('asks for a re-save of a label older than formatVersion 3', () => {
    const resave = 'Open and save this label in Label Lab first'
    // v1: a config.json, or a label.json with no formatVersion or 1.
    expect(() => readLabelFile(zip({ 'config.json': '{"version":1}' }))).toThrow(resave)
    expect(() => readLabelFile(zip({ 'label.json': '{"values":{}}' }))).toThrow(resave)
    expect(() => readLabelFile(zip({ 'label.json': '{"formatVersion":1}' }))).toThrow(resave)
    // v2
    const v2 = { ...fixture, formatVersion: 2 }
    expect(() => readLabelFile(zip({ 'label.json': JSON.stringify(v2) }))).toThrow(resave)
  })

  it('ignores empty legacy directories and filesystem metadata', () => {
    const bytes = zip({
      'label.json': JSON.stringify(fixture),
      'collab-left/': '',
      'collab-center/.DS_Store': '',
      'collab-left/._logo.png': '',
      'collab-left/Thumbs.db': '',
    })
    expect(readLabelFile(bytes)).toEqual(amethyst)
  })

  it('reads plain strings like text runs, including markers and leading decimals', () => {
    const result = readLabelFile(zipWith({ name: '_Amber_', styleLine: '**IPA**', abv: '**.5%**' }))
    expect(result).toMatchObject({ name: 'Amber', style: 'IPA', abv: 0.5 })
  })

  it.each(['-5%', '5-7%', '5.5.5%', '5% or 7%', '21%'])('does not guess an ABV from %s', (abv) => {
    const result = readLabelFile(zipWith({ abv }))
    expect(result.abv).toBeUndefined()
    expect(result.notes).toContainEqual(expect.stringContaining(abv))
  })

  it('parses ABV text and notes what it cannot read', () => {
    expect(readLabelFile(zipWith({ abv: [run('9.0%')] })).abv).toBe(9)
    expect(readLabelFile(zipWith({ abv: [run('ABV 9')] })).abv).toBe(9)
    const bad = readLabelFile(zipWith({ abv: [run('tbd')] }))
    expect(bad.abv).toBeUndefined()
    expect(bad.notes).toContain('The label\'s ABV "tbd" is not a number')
  })

  it('notes a value the label does not have', () => {
    const r = readLabelFile(zipWith({ abv: [run('  ')], barcode: undefined }))
    expect(r.abv).toBeUndefined()
    expect(r.upc).toBeUndefined()
    expect(r.notes).toEqual(['The label has no ABV', 'The label has no UPC'])
  })

  it("falls back to the master's UPC only when the label stores none", () => {
    const unedited = readLabelFile(zipWith({ barcode: undefined }), '850051366224')
    expect(unedited.upc).toBe('850051366224')
    expect(unedited.notes).toEqual([])
    expect(readLabelFile(zipWith({}), '850051366224').upc).toBe('860009737655')
  })

  it.each(['', '   '])(
    'keeps an explicit blank barcode %j blank despite a master default',
    (barcode) => {
      const result = readLabelFile(zipWith({ barcode }), '850051366224')
      expect(result.upc).toBeUndefined()
      expect(result.notes).toContain('The label has no UPC')
      const { changes } = planLabelFill(result, {}, uha, null)
      expect(changes.map(({ path }) => path)).toEqual(['name', 'abv', 'style', 'hops'])
    },
  )

  it('joins a name or style typed on several lines', () => {
    const r = readLabelFile(
      zipWith({
        name: [run('Nectaron'), run(' SubZero ')],
        styleLine: [run('Hazy India'), run('Pale Ale')],
      }),
    )
    expect(r.name).toBe('Nectaron SubZero')
    expect(r.style).toBe('Hazy India Pale Ale')
    expect(r.notes).toEqual([])
  })

  it('title-cases a name typed all caps or all lowercase, and keeps a mixed-case one', () => {
    const nameOf = (...lines: string[]) =>
      readLabelFile(zipWith({ name: lines.map((line) => run(line)) })).name
    expect(nameOf('BLUE AGATE')).toBe('Blue Agate')
    expect(nameOf('ball python')).toBe('Ball Python')
    // The label prints "RED FOX" whichever way it was typed.
    expect(nameOf('RED FOX')).toBe('Red Fox')
    expect(nameOf('red fox')).toBe('Red Fox')
    expect(nameOf('BLUE', 'AGATE')).toBe('Blue Agate')
    expect(nameOf('McKenzie Pils')).toBe('McKenzie Pils')
    expect(nameOf('Lupula DDH')).toBe('Lupula DDH')
  })

  it("drops Label Lab's bold and white-ink markers, as the label prints", () => {
    const r = readLabelFile(
      zipWith({
        name: [run('**Amethyst**')],
        styleLine: [run('West Coast _IPA_')],
        description: [run('**HOPS**', true), run('**Citra** Cryo'), run('_**Mosaic**_')],
      }),
    )
    expect(r.name).toBe('Amethyst')
    expect(r.style).toBe('West Coast IPA')
    expect(r.hops).toBe('Citra Cryo, Mosaic')
  })

  it('keeps a marker that has no closing partner, as the label prints it', () => {
    const r = readLabelFile(
      zipWith({
        // Mixed case, so the name's title-casing leaves it alone.
        name: [run('Hop_Kief')],
        description: [run('HOPS', true), run('HBC_586'), run('2 ** 3'), run('a_b_c_d')],
      }),
    )
    expect(r.name).toBe('Hop_Kief')
    expect(r.hops).toBe('HBC_586, 2 ** 3, abc_d')
  })

  it('leaves hops out with no HOPS heading, and stops at the next heading', () => {
    const withHeading = readLabelFile(
      zipWith({
        description: [run('HOPS', true), run('A'), run('B'), run('MALT', true), run('C')],
      }),
    )
    expect(withHeading.hops).toBe('A, B')

    const noHeading = readLabelFile(zipWith({ description: [run('A'), run('B')] }))
    expect(noHeading.hops).toBeUndefined()
    expect(noHeading.notes).toEqual(['The label has no hops list'])
  })
})

describe('readMasterFile', () => {
  const master = (layers: unknown) =>
    zip({ 'master.json': JSON.stringify({ id: 'lolev', name: 'Lolev', layers }) })

  it("reads the barcode layer's default as the master's UPC", () => {
    const layers = [
      { id: 'name', kind: 'text' },
      { id: 'barcode', kind: 'barcode', value: ' 850051366224 ' },
    ]
    expect(readMasterFile(master(layers))).toEqual({
      id: 'lolev',
      name: 'Lolev',
      upc: '850051366224',
    })
  })

  it('reads no UPC from a master with no barcode, a blank one, or one switched off', () => {
    expect(readMasterFile(master(undefined)).upc).toBeUndefined()
    expect(readMasterFile(master([{ id: 'barcode', kind: 'barcode', value: ' ' }])).upc).toBe(
      undefined,
    )
    expect(
      readMasterFile(
        master([{ id: 'barcode', kind: 'barcode', value: '850051366224', enabled: false }]),
      ).upc,
    ).toBeUndefined()
    expect(readMasterFile(master([null, { id: 'barcode', kind: 'text' }])).upc).toBeUndefined()
  })
})

describe('planLabelFill', () => {
  it('plans every field for a blank beer, with tier prices and glass', () => {
    const { changes } = planLabelFill(amethyst, {}, uha, amethystTier)
    expect(Object.fromEntries(changes.map((c) => [c.path, c.value]))).toEqual({
      name: 'Amethyst',
      abv: 9,
      style: 'style-uha',
      hops: amethyst.hops,
      upc: '860009737655',
      draftPrice: 9,
      fourPack: 27,
      glass: 'uha',
    })
    expect(changes.find((c) => c.path === 'style')).toMatchObject({
      from: '',
      to: 'Ultra Hopped Ale',
    })
    expect(changes.find((c) => c.path === 'glass')).toMatchObject({ from: '', to: 'UHA' })
    expect(changes.find((c) => c.path === 'fourPack')).toMatchObject({ from: '', to: '$27' })
  })

  it('overwrites differing values and skips equal ones', () => {
    const { changes } = planLabelFill(
      amethyst,
      { name: 'Amethyst', draftPrice: 8 },
      null,
      amethystTier,
    )
    expect(changes.find((c) => c.path === 'draftPrice')).toMatchObject({ from: '$8', to: '$9' })
    expect(changes.some((c) => c.path === 'name')).toBe(false)
  })

  it('says so when the beer already matches', () => {
    const all = {
      name: 'Amethyst',
      abv: 9,
      style: 'style-uha',
      hops: amethyst.hops,
      upc: '860009737655',
      draftPrice: 9,
      fourPack: 27,
      glass: 'uha',
    }
    expect(planLabelFill(amethyst, all, uha, amethystTier)).toEqual({
      changes: [],
      notes: ['The beer already matches this label'],
    })
  })

  it('does not say the beer matches when the label gave nothing usable', () => {
    const r = planLabelFill({ notes: ['The label has no name'] }, {}, null, null)
    expect(r).toEqual({ changes: [], notes: ['The label has no name'] })
  })

  it('does not say the beer matches when a field was skipped', () => {
    const r = planLabelFill({ style: 'Mystery Ale', notes: [] }, {}, null, null)
    expect(r.changes).toEqual([])
    expect(r.notes).toEqual(['No style is named "Mystery Ale", so the style was not changed'])
  })

  it('says the style lookup failed, not that no style matches, when it could not run', () => {
    const r = planLabelFill({ style: 'Mystery Ale', notes: [] }, {}, 'lookup-failed', null)
    expect(r.notes).toEqual([
      'Couldn\'t look up the style "Mystery Ale", so the style was not changed',
    ])
    expect(r.changes).toEqual([])
  })

  it('notes a missing style match and an unknown UPC, keeping prices and glass', () => {
    const r = planLabelFill({ ...amethyst, upc: '123' }, {}, null, null)
    expect(r.notes).toEqual([
      'No style is named "Ultra Hopped Ale", so the style was not changed',
      'UPC 123 matches no price tier, so prices and glassware were not changed',
    ])
    expect(r.changes.map((c) => c.path)).not.toContain('draftPrice')
    expect(r.changes.map((c) => c.path)).not.toContain('glass')
  })

  it('uses edited catalog prices and a newly created tier, not historical defaults', () => {
    const tier = {
      ...amethystTier,
      id: 'custom',
      tier: 15,
      upc: '111111111111',
      draftPrice: 12.5,
      fourPack: 35,
      glass: 'teku' as const,
    }
    const { changes } = planLabelFill({ ...amethyst, upc: tier.upc }, {}, uha, tier)
    expect(Object.fromEntries(changes.map(({ path, value }) => [path, value]))).toMatchObject({
      draftPrice: 12.5,
      fourPack: 35,
      glass: 'teku',
    })
  })

  it('keeps both protected prices but still plans the matched glass', () => {
    const { changes, notes } = planLabelFill(
      amethyst,
      { draftPrice: 4, fourPack: 11, glass: 'pint' },
      uha,
      amethystTier,
      true,
    )
    expect(changes.map(({ path }) => path)).not.toContain('draftPrice')
    expect(changes.map(({ path }) => path)).not.toContain('fourPack')
    expect(changes.find(({ path }) => path === 'glass')?.value).toBe('uha')
    expect(notes).toContain('Keep custom prices is on, so draft and 4-pack prices were not changed')
  })

  it('distinguishes a failed catalog request from an unmatched UPC and still plans details', () => {
    const { changes, notes } = planLabelFill(amethyst, {}, uha, 'lookup-failed')
    expect(changes.find(({ path }) => path === 'name')?.value).toBe('Amethyst')
    expect(changes.map(({ path }) => path)).not.toContain('draftPrice')
    expect(changes.map(({ path }) => path)).not.toContain('fourPack')
    expect(changes.map(({ path }) => path)).not.toContain('glass')
    expect(notes).toEqual([
      "Couldn't look up the price tier for UPC 860009737655, so prices and glassware were not changed",
    ])
  })

  it('carries the label reader notes through', () => {
    const r = planLabelFill(
      { ...amethyst, abv: undefined, notes: ['The label has no ABV'] },
      {},
      uha,
      amethystTier,
    )
    expect(r.notes).toEqual(['The label has no ABV'])
    expect(r.changes.map((c) => c.path)).not.toContain('abv')
  })
})

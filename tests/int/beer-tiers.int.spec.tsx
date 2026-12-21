/**
 * The beer price-tier table (keyed by UPC) and the note under the beer's UPC
 * field that names the tier a typed UPC belongs to.
 */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TIERS, tierForUpc, tierLabel } from '@/lib/beers/tiers'
import { UpcTier } from '@/src/components/admin/UpcTier'

const field = vi.hoisted(() => ({ value: undefined as string | undefined }))

vi.mock('@payloadcms/ui', () => ({
  useField: () => ({ value: field.value }),
}))

afterEach(cleanup)

describe('tier table', () => {
  it('maps each of the eight UPCs to its tier', () => {
    expect(TIERS).toHaveLength(8)
    expect(tierForUpc('860009737655')).toMatchObject({
      tier: 7,
      draftPrice: 9,
      fourPack: 27,
      glass: 'uha',
      series: 'Dart frogs & minerals',
    })
    expect(tierForUpc('850051366040')).toMatchObject({
      tier: 1,
      draftPrice: 7,
      fourPack: 14,
      glass: 'stein',
    })
    expect(tierForUpc('860009737617')).toMatchObject({ tier: 3, glass: 'pint' })
    expect(tierForUpc('860009737600')).toMatchObject({ tier: 8, draftPrice: 11, fourPack: 29 })
  })

  it('carries every tier from the price table', () => {
    expect(
      TIERS.map(({ tier, upc, draftPrice, fourPack, glass, series }) => [
        tier,
        upc,
        draftPrice,
        fourPack,
        glass,
        series,
      ]),
    ).toEqual([
      [1, '850051366040', 7, 14, 'stein', undefined],
      [2, '860009737631', 7, 16, 'stein', undefined],
      [3, '860009737617', 8, 19, 'pint', undefined],
      [4, '850051366156', 8, 22, 'uha', undefined],
      [5, '850051366170', 9, 23, 'uha', undefined],
      [6, '850051366224', 9, 24, 'uha', 'Mammals'],
      [7, '860009737655', 9, 27, 'uha', 'Dart frogs & minerals'],
      [8, '860009737600', 11, 29, 'uha', undefined],
    ])
  })

  it('ignores UPC-A separators but not arbitrary punctuation', () => {
    expect(tierForUpc('8 60009 73765 5')?.tier).toBe(7)
    expect(tierForUpc('8-60009-73765-5')?.tier).toBe(7)
    expect(tierForUpc('8.60009.73765.5')).toBeUndefined()
    expect(tierForUpc(' 860009737655 ')?.tier).toBe(7)
    expect(tierForUpc('850051366095')).toBeUndefined()
    expect(tierForUpc('')).toBeUndefined()
    expect(tierForUpc(undefined)).toBeUndefined()
    expect(tierForUpc(null)).toBeUndefined()
  })

  it('labels a tier with its series when it has one', () => {
    expect(tierLabel(tierForUpc('860009737655')!)).toBe('Tier 7 · Dart frogs & minerals')
    expect(tierLabel(tierForUpc('850051366040')!)).toBe('Tier 1')
  })
})

describe('UpcTier', () => {
  it('shows the tier, a miss, or nothing', () => {
    field.value = '860009737655'
    const hit = render(<UpcTier path="upc" />)
    expect(hit.container.textContent).toBe('Tier 7 · Dart frogs & minerals · $9 draft · $27 4-pack')
    hit.unmount()

    field.value = '123'
    const miss = render(<UpcTier path="upc" />)
    expect(miss.container.textContent).toBe('No price tier uses this UPC')
    expect(miss.container.querySelector('[role="alert"]')).toBeNull()
    miss.unmount()

    field.value = ''
    const blank = render(<UpcTier path="upc" />)
    expect(blank.container.innerHTML).toBe('')
  })
})

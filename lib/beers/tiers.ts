/**
 * The fixed price tiers for beers, keyed by the tier's UPC. A tier sets the
 * draft price, the 4-pack price and the glass; some tiers belong to a named
 * series. The beer editor uses it to name a typed UPC's tier, and the label
 * fill uses it to set prices and glass from a label's UPC.
 */

/** The beer `glass` select values. */
export type Glass = 'pint' | 'stein' | 'teku' | 'uha'

export interface Tier {
  tier: number
  upc: string
  series?: string
  /** Draft price in dollars. */
  draftPrice: number
  /** 4-pack price in dollars. */
  fourPack: number
  glass: Glass
}

export const TIERS: readonly Tier[] = [
  { tier: 1, upc: '850051366040', draftPrice: 7, fourPack: 14, glass: 'stein' },
  { tier: 2, upc: '860009737631', draftPrice: 7, fourPack: 16, glass: 'stein' },
  { tier: 3, upc: '860009737617', draftPrice: 8, fourPack: 18, glass: 'pint' },
  { tier: 4, upc: '850051366156', draftPrice: 8, fourPack: 22, glass: 'uha' },
  { tier: 5, upc: '850051366170', draftPrice: 9, fourPack: 23, glass: 'uha' },
  { tier: 6, upc: '850051366224', series: 'Mammals', draftPrice: 9, fourPack: 24, glass: 'uha' },
  {
    tier: 7,
    upc: '860009737655',
    series: 'Dart frogs & minerals',
    draftPrice: 9,
    fourPack: 27,
    glass: 'uha',
  },
  { tier: 8, upc: '860009737600', draftPrice: 11, fourPack: 29, glass: 'uha' },
]

/** The tier whose UPC this is, ignoring surrounding spaces; undefined when none matches. */
export function tierForUpc(upc: string | null | undefined): Tier | undefined {
  const trimmed = upc?.trim()
  return trimmed ? TIERS.find((t) => t.upc === trimmed) : undefined
}

/** "Tier 7 · Dart frogs & minerals", or "Tier 1" when the tier has no series. */
export function tierLabel(tier: Tier): string {
  return tier.series ? `Tier ${tier.tier} · ${tier.series}` : `Tier ${tier.tier}`
}

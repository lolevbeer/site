import type { Tier } from '@/lib/beers/tiers'

/** Example catalog records returned by Payload, not runtime defaults. */
export const amethystTier: Tier = {
  id: 'tier-amethyst',
  tier: 7,
  upc: '860009737655',
  series: 'Dart frogs & minerals',
  draftPrice: 9,
  fourPack: 27,
  glass: 'uha',
}

export const masterTier: Tier = {
  id: 'tier-master',
  tier: 6,
  upc: '850051366224',
  series: 'Mammals',
  draftPrice: 9,
  fourPack: 24,
  glass: 'uha',
}

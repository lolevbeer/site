import type { PricingTier } from '@/src/payload-types'

export type Tier = Pick<
  PricingTier,
  'id' | 'tier' | 'upc' | 'series' | 'draftPrice' | 'fourPack' | 'glass'
>
export type Glass = PricingTier['glass']

/** Label Lab ignores spaces and hyphens when printing UPC-A. Keep leading zeros. */
export function normalizeUpc(upc?: string | null): string {
  return upc?.replace(/[\s-]/g, '') ?? ''
}

export function tierLabel(tier: Tier): string {
  return tier.series ? `Tier ${tier.tier} · ${tier.series}` : `Tier ${tier.tier}`
}

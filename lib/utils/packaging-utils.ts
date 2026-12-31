/**
 * Determines the packaging type label for a beer based on its pricing fields.
 * Beers on "cans" menus may actually be bottled — use pricing to distinguish.
 */
import type { Beer as PayloadBeer } from '@/src/payload-types'
import { formatPrice } from '@/lib/utils/formatters'

export type PackagingType = 'cans' | 'bottles' | 'cans_and_bottles'

/** A price field counts only when it is a positive number; 0 or unset means "not sold this way". */
export function isSold(price: number | null | undefined): price is number {
  return typeof price === 'number' && price > 0
}

/**
 * Determine packaging type from beer pricing fields.
 * - fourPack set → cans
 * - bottlePrice set → bottles
 * - both set → cans_and_bottles
 * Falls back to 'cans' if neither is set (legacy behavior).
 */
export function getPackagingType(
  beer: Pick<PayloadBeer, 'fourPack' | 'bottlePrice'>,
): PackagingType {
  const hasCans = isSold(beer.fourPack)
  const hasBottles = isSold(beer.bottlePrice)

  if (hasCans && hasBottles) return 'cans_and_bottles'
  if (hasBottles) return 'bottles'
  return 'cans'
}

const PACKAGING_COPY = {
  cans: {
    available: 'Cans Available',
    unavailable: 'No Cans',
    draftOnly: 'No cans available at this time — draft only',
    availableAt: 'Cans available at',
  },
  bottles: {
    available: 'Bottles Available',
    unavailable: 'No Bottles',
    draftOnly: 'No bottles available at this time — draft only',
    availableAt: 'Bottles available at',
  },
  cans_and_bottles: {
    available: 'Cans & Bottles Available',
    unavailable: 'No Cans or Bottles',
    draftOnly: 'No cans or bottles available at this time — draft only',
    availableAt: 'Cans & bottles available at',
  },
} satisfies Record<
  PackagingType,
  Record<'available' | 'unavailable' | 'draftOnly' | 'availableAt', string>
>

/**
 * Get the user-facing "available" badge label for a beer's packaging.
 */
export function getPackagingLabel(type: PackagingType): string {
  return (PACKAGING_COPY[type] ?? PACKAGING_COPY.cans).available
}

/**
 * Get the "not available" label when a beer is draft-only.
 */
export function getNoPackagingLabel(type: PackagingType): string {
  return (PACKAGING_COPY[type] ?? PACKAGING_COPY.cans).unavailable
}

/**
 * Get the draft-only availability message.
 */
export function getDraftOnlyMessage(type: PackagingType): string {
  return (PACKAGING_COPY[type] ?? PACKAGING_COPY.cans).draftOnly
}

/**
 * Lead-in for the packaged availability line ("Cans available at"); the beer
 * page follows it with the linked taproom names.
 */
export function getPackagingAvailableAtPrefix(type: PackagingType): string {
  return (PACKAGING_COPY[type] ?? PACKAGING_COPY.cans).availableAt
}

/**
 * The draft price the site shows: the half pour for a "Half Pour Only" beer,
 * whose full draft price is hidden everywhere (see Beers.halfPourOnly),
 * otherwise the full pour. Check it with isSold before showing it.
 */
export function getShownDraftPrice(beer: {
  draftPrice?: number | null
  halfPour?: number | null
  halfPourOnly?: boolean | null
}): number | null | undefined {
  return beer.halfPourOnly ? beer.halfPour : beer.draftPrice
}

/**
 * Price lines for the beer detail page ("Draft $7", "4 Pack $15", ...): draft
 * only when the beer is on tap somewhere ("Half Pour $4" instead for a Half
 * Pour Only beer), packaged prices only when it is on a cans menu, and never a
 * price that isn't sold (0 or unset).
 */
export function getPricingLines(
  beer: Pick<PayloadBeer, 'draftPrice' | 'halfPour' | 'halfPourOnly' | 'fourPack' | 'bottlePrice'>,
  { onTap, inCans }: { onTap: boolean; inCans: boolean },
): string[] {
  const lines: string[] = []
  const draftPrice = getShownDraftPrice(beer)
  if (onTap && isSold(draftPrice)) {
    lines.push(`${beer.halfPourOnly ? 'Half Pour' : 'Draft'} ${formatPrice(draftPrice)}`)
  }
  if (inCans && isSold(beer.fourPack)) lines.push(`4 Pack ${formatPrice(beer.fourPack)}`)
  if (inCans && isSold(beer.bottlePrice)) lines.push(`Bottle ${formatPrice(beer.bottlePrice)}`)
  return lines
}

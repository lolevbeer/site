/**
 * Move the former fixed beer tiers into Payload without changing any beers.
 * Local API creates retain the collection's validation, hooks and version history.
 * Existing matching rows are never rewritten, including after a partial run.
 */
import type { MigrateUpArgs } from '@payloadcms/db-mongodb'

// Historical migration data, not a runtime fallback. Source: 77c2450:lib/beers/tiers.ts.
const INITIAL_TIERS = [
  { tier: 1, upc: '850051366040', draftPrice: 7, fourPack: 14, glass: 'stein' },
  { tier: 2, upc: '860009737631', draftPrice: 7, fourPack: 16, glass: 'stein' },
  { tier: 3, upc: '860009737617', draftPrice: 8, fourPack: 19, glass: 'pint' },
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
] as const

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  const existing = await payload.find({
    collection: 'pricing-tiers',
    where: {
      or: [
        { tier: { in: INITIAL_TIERS.map(({ tier }) => tier) } },
        { upc: { in: INITIAL_TIERS.map(({ upc }) => upc) } },
      ],
    },
    pagination: false,
    trash: true, // Trashed tiers still reserve their number and UPC.
    depth: 0,
    overrideAccess: true,
    req,
  })
  const byTier = new Map<number, (typeof existing.docs)[number]>()
  const byUpc = new Map<string, (typeof existing.docs)[number]>()

  // Preflight every match before creating anything; never guess which duplicate
  // or mismatched identity should survive, and never delete a staff-edited row.
  for (const row of existing.docs) {
    if (byTier.has(row.tier) || byUpc.has(row.upc)) {
      throw new Error(
        `Duplicate pricing tiers for tier ${row.tier} or UPC ${row.upc}; resolve before retrying`,
      )
    }
    byTier.set(row.tier, row)
    byUpc.set(row.upc, row)
  }
  for (const tier of INITIAL_TIERS) {
    const tierMatch = byTier.get(tier.tier)
    const upcMatch = byUpc.get(tier.upc)
    if ((tierMatch && tierMatch.upc !== tier.upc) || (upcMatch && upcMatch.tier !== tier.tier)) {
      throw new Error(
        `Conflicting pricing tier ${tier.tier} / UPC ${tier.upc}; resolve before retrying`,
      )
    }
  }

  for (const tier of INITIAL_TIERS) {
    if (byTier.has(tier.tier)) continue

    await payload.create({
      collection: 'pricing-tiers',
      data: tier,
      context: { skipRevalidate: true },
      overrideAccess: true,
      req,
    })
  }
}

export async function down(): Promise<void> {
  // Preserve tiers and their versions: staff may have customized or added rows.
  // The prior deployment ignores this collection, so rollback needs no deletion.
}

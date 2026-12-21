/** Pricing-tier migration retries preserve staff edits and never rewrite beers. */
import { describe, expect, it, vi } from 'vitest'
import { up } from '@/src/migrations/20261221_120000_seed_pricing_tiers'

type TierRow = {
  id: string
  tier: number
  upc: string
  series?: string | null
  draftPrice: number
  fourPack: number
  glass: string
  updatedBy?: string | null
}

function migrationFixture(initialRows: TierRow[] = [], failAtTier?: number) {
  const rows = initialRows.slice()
  const req = { context: {} }
  const find = vi.fn(async () => ({ docs: rows }))
  const create = vi.fn(async ({ data }: { data: Omit<TierRow, 'id'> }) => {
    if (data.tier === failAtTier) {
      failAtTier = undefined
      throw new Error('Interrupted tier creation')
    }
    const row = { ...data, id: `tier-${data.tier}` }
    rows.push(row)
    return row
  })
  const update = vi.fn()
  const deleteDocument = vi.fn()
  const payload = { find, create, update, delete: deleteDocument }
  const args = { payload, req } as unknown as Parameters<typeof up>[0]
  return { args, rows, req, find, create, update, deleteDocument }
}

const customTier: TierRow = {
  id: 'staff-tier',
  tier: 3,
  upc: '860009737617',
  series: 'Staff series',
  draftPrice: 12,
  fourPack: 25,
  glass: 'teku',
  updatedBy: 'editor',
}

const eighthTier: TierRow = {
  id: 'eighth-tier',
  tier: 8,
  upc: '860009737600',
  draftPrice: 11,
  fourPack: 29,
  glass: 'uha',
}

describe('seed pricing tiers migration', () => {
  it('creates all eight original tier/UPC pairs and prices, including Tier 3 at $19', async () => {
    const { args, rows, req, find, create, update, deleteDocument } = migrationFixture()

    await up(args)

    expect(
      rows.map(({ tier, upc, draftPrice, fourPack, glass, series }) => [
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
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'pricing-tiers',
        pagination: false,
        trash: true,
        overrideAccess: true,
        req,
        where: {
          or: [
            { tier: { in: rows.map(({ tier }) => tier) } },
            { upc: { in: rows.map(({ upc }) => upc) } },
          ],
        },
      }),
    )
    for (const [options] of create.mock.calls) {
      expect(options).toMatchObject({ collection: 'pricing-tiers', overrideAccess: true, req })
    }
    expect(update).not.toHaveBeenCalled()
    expect(deleteDocument).not.toHaveBeenCalled()
  })

  it('fills missing pairs without overwriting any customized matching row', async () => {
    const existing = { ...customTier }
    const { args, rows, create } = migrationFixture([existing])

    await up(args)

    expect(rows.find(({ tier }) => tier === 3)).toEqual(customTier)
    expect(create.mock.calls.map(([{ data }]) => data.tier)).toEqual([1, 2, 4, 5, 6, 7, 8])
    create.mockClear()

    await up(args)

    expect(create).not.toHaveBeenCalled()
    expect(rows.find(({ tier }) => tier === 3)).toEqual(customTier)
  })

  it('completes an interrupted run while preserving edits made before the retry', async () => {
    const { args, rows, create } = migrationFixture([], 4)

    await expect(up(args)).rejects.toThrow('Interrupted tier creation')
    expect(rows.map(({ tier }) => tier)).toEqual([1, 2, 3])
    rows[1].fourPack = 31
    rows[1].series = 'Edited during recovery'
    create.mockClear()

    await up(args)

    expect(create.mock.calls.map(([{ data }]) => data.tier)).toEqual([4, 5, 6, 7, 8])
    expect(rows.map(({ tier }) => tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(rows[1]).toMatchObject({ tier: 2, fourPack: 31, series: 'Edited during recovery' })
  })

  it.each<[string, TierRow[]]>([
    ['a tier assigned to a different UPC', [{ ...eighthTier, upc: '123456789012' }]],
    ['a UPC assigned to a different tier', [{ ...eighthTier, tier: 9 }]],
    ['duplicate exact pairs', [eighthTier, { ...eighthTier, id: 'duplicate' }]],
    [
      'duplicate tier numbers',
      [eighthTier, { ...eighthTier, id: 'duplicate', upc: '123456789012' }],
    ],
    ['duplicate UPCs', [eighthTier, { ...eighthTier, id: 'duplicate', tier: 9 }]],
  ])('refuses %s before creating or modifying any rows', async (_reason, initialRows) => {
    const { args, rows, create, update, deleteDocument } = migrationFixture(initialRows)

    await expect(up(args)).rejects.toThrow(/Duplicate pricing tiers|Conflicting pricing tier/)

    expect(rows).toEqual(initialRows)
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(deleteDocument).not.toHaveBeenCalled()
  })
})

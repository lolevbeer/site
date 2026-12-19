/**
 * Collection cache maps used by hooks and by bulk writers that skip
 * per-document revalidation then call revalidateForCollection once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const publishKioskInvalidate = vi.hoisted(() => vi.fn())
vi.mock('@/lib/ably/publish', () => ({ publishKioskInvalidate }))

const revalidateTag = vi.fn()
const revalidatePath = vi.fn()
vi.mock('next/cache', () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}))

import { Locations } from '@/src/collections/Locations'
import { revalidateForCollection, revalidationPlugin } from '@/src/plugins/revalidation-plugin'
import type { Config } from 'payload'

type Hook = (args: {
  doc: object
  previousDoc?: object
  req?: object
  context?: object
}) => Promise<unknown>

async function hooksFor(slug: string) {
  const config = await revalidationPlugin({
    collections: [{ slug, fields: [] }],
  } as unknown as Config)
  const hooks = config.collections![0].hooks!
  return { afterChange: hooks.afterChange![0] as Hook, afterDelete: hooks.afterDelete![0] as Hook }
}

const hardExpired = () =>
  revalidateTag.mock.calls
    .filter(([, profile]) => typeof profile === 'object')
    .map(([tag]) => tag)
    .sort()

describe('kiosk cache invalidation', () => {
  // Only the tags the kiosk stream responses carry are hard-expired (a push
  // triggers one fetch that must be fresh). Every other tag, including the broad
  // 'menus'/'locations' that public pages share, stays stale-while-revalidate.
  it.each([
    ['menus', ['kiosk-menus'], ['menus']],
    ['locations', ['kiosk-menus'], ['locations', 'menus']],
    ['products', ['kiosk-menus'], ['products', 'menus']],
    ['events', ['events'], []],
    ['recurring-events', ['events'], []],
  ])('%s expires only kiosk tags before the next display fetch', async (slug, hard, soft) => {
    const { afterChange, afterDelete } = await hooksFor(slug)
    for (const hook of [afterChange, afterDelete]) {
      revalidateTag.mockClear()
      await hook({ doc: {} })
      expect(hardExpired()).toEqual(hard)
      for (const tag of soft) expect(revalidateTag).toHaveBeenCalledWith(tag, 'max')
    }
  })
})

describe('marking lines cleaned', () => {
  const doc = { id: 'loc-1', slug: 'lolev-zelienople', name: 'Zelienople' }

  beforeEach(() => {
    revalidateTag.mockReset()
    revalidatePath.mockReset()
    publishKioskInvalidate.mockReset()
  })

  // The date shows only on /m boards, and every public page carries 'locations'
  // through the root layout, so this routine save must not touch public caches.
  it('refreshes the menu boards without invalidating public pages', async () => {
    const { afterChange } = await hooksFor('locations')
    await afterChange({ doc, context: { kioskOnly: true } })
    expect(revalidateTag.mock.calls).toEqual([['kiosk-menus', { expire: 0 }]])
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu' })
  })

  it('leaves every other location save on the full fan-out', async () => {
    const { afterChange } = await hooksFor('locations')
    await afterChange({ doc })
    expect(revalidateTag).toHaveBeenCalledWith('locations', 'max')
  })

  // Runs the real Locations hook: only a PATCH with nothing else in it qualifies.
  it.each([
    [{ markLinesCleanedToday: true }, true],
    [{ markLinesCleanedToday: true, active: false }, false],
  ])('flags %j as kiosk-only: %s', async (body, kioskOnly) => {
    const context: Record<string, unknown> = {}
    const beforeChange = Locations.hooks!.beforeChange![0] as unknown as (args: {
      context: object
      data: object
      req: object
      originalDoc: object
    }) => Promise<unknown>
    await beforeChange({ context, data: { ...body }, req: { data: body }, originalDoc: doc })
    expect(context.kioskOnly).toBe(kioskOnly)
  })
})

describe('draft-only saves', () => {
  beforeEach(() => {
    revalidateTag.mockReset()
    revalidatePath.mockReset()
    publishKioskInvalidate.mockReset()
  })

  it('skip cache invalidation and kiosk pushes: nothing published changed', async () => {
    const { afterChange } = await hooksFor('menus')
    await afterChange({
      doc: { _status: 'draft', url: 'z-cans' },
      req: { query: { draft: 'true' } },
    })
    expect(revalidateTag).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(publishKioskInvalidate).not.toHaveBeenCalled()
  })

  it('still run for publish, unpublish, and deletes', async () => {
    const { afterChange, afterDelete } = await hooksFor('menus')
    await afterChange({ doc: { _status: 'published', url: 'z-cans' }, req: { query: {} } })
    expect(publishKioskInvalidate).toHaveBeenCalledTimes(1)
    // Unpublish sends _status draft without draft=true.
    await afterChange({ doc: { _status: 'draft', url: 'z-cans' }, req: { query: {} } })
    expect(publishKioskInvalidate).toHaveBeenCalledTimes(2)
    await afterDelete({
      doc: { _status: 'draft', url: 'z-cans' },
      req: { query: { draft: 'true' } },
    })
    expect(publishKioskInvalidate).toHaveBeenCalledTimes(3)
  })
})

describe('kiosk push keys', () => {
  const findByID = vi.fn()
  const req = { payload: { findByID }, query: {} }

  beforeEach(() => {
    revalidateTag.mockReset()
    publishKioskInvalidate.mockReset()
    findByID.mockReset()
  })

  it('expires only the changed URL on menu save and delete', async () => {
    const { afterChange, afterDelete } = await hooksFor('menus')
    for (const hook of [afterChange, afterDelete]) {
      revalidateTag.mockClear()
      await hook({ doc: { url: 'l-cans' } })
      expect(hardExpired()).toEqual(['menu-l-cans'])
      expect(revalidateTag).toHaveBeenCalledWith('menus', 'max')
    }
  })

  it('keeps very long menu URLs within the Next tag limit', async () => {
    const { afterChange } = await hooksFor('menus')
    await afterChange({ doc: { url: 'a'.repeat(252) } })
    expect(hardExpired()).toEqual(['kiosk-menus'])
  })

  it('refreshes both URLs on a rename, including a cached 404 at the new URL', async () => {
    const { afterChange } = await hooksFor('menus')
    await afterChange({ previousDoc: { url: 'old' }, doc: { url: 'new' } })
    expect(hardExpired()).toEqual(['menu-new', 'menu-old'])
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu', keys: ['old', 'new'] })
  })

  it('falls back to all boards when a draft hides the previous published URL or on batch saves', async () => {
    const { afterChange } = await hooksFor('menus')
    await afterChange({ previousDoc: { _status: 'draft' }, doc: { url: 'new' } })
    expect(hardExpired()).toEqual(['kiosk-menus'])
    revalidateTag.mockClear()
    revalidateForCollection('menus')
    expect(hardExpired()).toEqual(['kiosk-menus'])
  })

  it('keeps unrelated location lookups warm after holiday edits', async () => {
    const { afterChange } = await hooksFor('holiday-hours')
    await afterChange({ doc: {} })
    expect(revalidateTag.mock.calls).toEqual([['holiday-hours', 'max']])
  })

  it('limits bulk review refreshes to pages that read reviews', () => {
    revalidateForCollection('beer-reviews')
    expect(revalidateTag.mock.calls).toEqual([['beer-reviews', { expire: 0 }]])
    expect(revalidatePath).toHaveBeenCalledWith('/beer/[variant]', 'page')
  })

  it('scopes a menu save to that menu url', async () => {
    const { afterChange } = await hooksFor('menus')
    await afterChange({ doc: { url: 'z-cans' }, req })
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu', keys: ['z-cans'] })
  })

  it('scopes an event save to its location slug when the relationship is populated', async () => {
    const { afterChange } = await hooksFor('events')
    await afterChange({ doc: { location: { id: 'loc-1', slug: 'lawrenceville' } }, req })
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events', keys: ['lawrenceville'] })
    expect(findByID).not.toHaveBeenCalled()
  })

  it.each(['events', 'recurring-events'])(
    'resolves a bare location id to its slug for %s saves, inside the save transaction',
    async (slug) => {
      findByID.mockResolvedValue({ slug: 'zelienople' })
      const { afterChange } = await hooksFor(slug)
      await afterChange({ doc: { location: 'loc-2' }, req })
      expect(findByID).toHaveBeenCalledWith(
        expect.objectContaining({
          collection: 'locations',
          id: 'loc-2',
          depth: 0,
          overrideAccess: true,
          req,
        }),
      )
      expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events', keys: ['zelienople'] })
    },
  )

  it('falls back to refreshing every display when the location cannot be resolved', async () => {
    findByID.mockRejectedValue(new Error('not found'))
    const { afterChange } = await hooksFor('events')
    await expect(afterChange({ doc: { location: 'gone' }, req })).resolves.toBeDefined()
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events' })
  })

  it('refreshes every display for an event saved with no location', async () => {
    const { afterChange } = await hooksFor('events')
    await afterChange({ doc: {}, req })
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events' })
    expect(findByID).not.toHaveBeenCalled()
  })

  // The events kiosk gets food only as a server-rendered prop, never through the
  // events stream, so a food save cannot change what a display would refetch.
  it.each(['food', 'recurring-food-schedules', 'recurring-food-exclusions', 'food-vendors'])(
    '%s saves push nothing to the kiosks and do no location lookup',
    async (slug) => {
      const { afterChange, afterDelete } = await hooksFor(slug)
      await afterChange({ doc: { location: 'loc-2' }, req })
      await afterDelete({ doc: { location: 'loc-2' }, req })
      expect(publishKioskInvalidate).not.toHaveBeenCalled()
      expect(findByID).not.toHaveBeenCalled()
      // Cache invalidation for the public food pages is unaffected.
      expect(revalidateTag).toHaveBeenCalledWith('food', 'max')
    },
  )

  // Menus embed the location (hours, lines cleaned) and 'kiosk-menus' is
  // hard-expired, so the push fetches fresh data. The events stream only carries
  // the location name, and its 'locations' cache is just marked stale, so an
  // events push would refetch stale data: it is deliberately not sent.
  it('pushes location edits to menu and events displays', async () => {
    const { afterChange } = await hooksFor('locations')
    await afterChange({ doc: { slug: 'lawrenceville' }, req })
    expect(publishKioskInvalidate).toHaveBeenCalledTimes(2)
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu' })
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events' })
  })

  it('batch invalidation (no doc) pushes without keys', async () => {
    revalidateForCollection('events')
    await vi.waitFor(() => expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'events' }))
  })
})

describe('revalidateForCollection', () => {
  beforeEach(() => {
    revalidateTag.mockReset()
    revalidatePath.mockReset()
  })

  it('invalidates homepage and location event pages for recurring-food writes', () => {
    revalidateForCollection('recurring-food-schedules')

    expect(revalidateTag.mock.calls.map((call) => call[0]).sort()).toEqual([
      'food',
      'recurring-food',
    ])
    expect(revalidatePath.mock.calls).toEqual(
      expect.arrayContaining([['/'], ['/food'], ['/e', 'layout']]),
    )
  })

  it('keeps beer bulk invalidation on the beers list paths', () => {
    revalidateForCollection('beers')

    expect(revalidateTag.mock.calls.map((call) => call[0]).sort()).toEqual([
      'beers',
      'coming-soon',
      'kiosk-menus',
      'menus',
    ])
    expect(revalidatePath.mock.calls.map((call) => call[0]).sort()).toEqual([
      '/',
      '/beer',
      '/beer/[variant]',
    ])
    expect(revalidatePath).toHaveBeenCalledWith('/beer/[variant]', 'page')
    // Kiosk menu streams must be fresh on the push; public pages sharing 'menus' need not be.
    expect(revalidateTag).toHaveBeenCalledWith('kiosk-menus', { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith('menus', 'max')
  })
})

describe('site-seo global hook', () => {
  it('revalidates the whole route tree, since every page reads it for metadata', async () => {
    revalidateTag.mockReset()
    revalidatePath.mockReset()
    const config = await revalidationPlugin({
      globals: [{ slug: 'site-seo', fields: [] }],
    } as unknown as Config)
    const hook = config.globals![0].hooks!.afterChange![0] as (args: {
      doc: object
    }) => Promise<unknown>

    await hook({ doc: {} })

    expect(revalidateTag).toHaveBeenCalledWith('site-seo', 'max')
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })
})

it('hard-expires populated Coming Soon and menus on style changes', async () => {
  const { afterChange, afterDelete } = await hooksFor('styles')
  for (const hook of [afterChange, afterDelete]) {
    revalidateTag.mockClear()
    publishKioskInvalidate.mockClear()
    await hook({ doc: {} })
    expect(revalidateTag).toHaveBeenCalledWith('coming-soon', { expire: 0 })
    expect(revalidateTag).toHaveBeenCalledWith('kiosk-menus', { expire: 0 })
    expect(publishKioskInvalidate).toHaveBeenCalledWith({ kind: 'menu' })
  }
})

describe('location rename', () => {
  // The rename hook has already recorded the old slug in aliases.
  it('revalidates the slug and every alias, landing page and events board', async () => {
    revalidatePath.mockReset()
    const { afterChange } = await hooksFor('locations')
    await afterChange({
      doc: { slug: 'lolev-strip', aliases: ['lolev-lawrenceville', 'older'] },
    })
    const paths = revalidatePath.mock.calls.map(([path]) => path)
    for (const slug of ['lolev-strip', 'lolev-lawrenceville', 'older']) {
      expect(paths).toContain(`/${slug}`)
      expect(paths).toContain(`/e/${slug}`)
    }
  })
})

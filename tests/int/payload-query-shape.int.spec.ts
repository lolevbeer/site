/**
 * Shape of the public Payload queries in lib/utils/payload-api.ts.
 *
 * - Catalog/menu queries must not serialize unbounded reviews or 3D label
 *   uploads. Next.js `unstable_cache` throws in dev (and skips in prod) when an
 *   entry exceeds 2MB — the full beers find crossed that on /beer.
 * - Every public fetcher reads as an anonymous visitor: each call must pass
 *   `overrideAccess: false` explicitly (see AGENTS.md, Access control) so
 *   collection and field access rules apply.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getRecurringFoodState } from '@/src/utils/recurring-food'

// Passes the cached function straight through, recording the cache options.
const unstableCache = vi.hoisted(() =>
  vi.fn((fn: (...args: unknown[]) => unknown, _key?: unknown, _options?: unknown) => fn),
)
vi.mock('next/cache', () => ({
  unstable_cache: unstableCache,
  revalidateTag: vi.fn(),
}))

vi.mock('@/lib/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const find = vi.fn()
const findGlobal = vi.fn()
vi.mock('payload', () => ({
  getPayload: vi.fn(async () => ({ find, findGlobal })),
}))
vi.mock('@/src/payload.config', () => ({ default: {} }))

// One scheduled vendor so getCombinedUpcomingFood reaches its food-vendors find.
vi.mock('@/src/utils/recurring-food', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/utils/recurring-food')>()),
  getRecurringFoodState: vi.fn(async (_payload: unknown, { year }: { year: number }) => ({
    year,
    schedules: { 'loc-1': { monday: { first: 'vendor-1' } } },
    exclusions: {},
    usingLegacyData: false,
  })),
}))

import {
  fetchGlobal,
  getActiveFAQs,
  getAllBeersFromPayload,
  getAllDistributorsGeoJSON,
  getAllLocations,
  getAllUpcomingEventsFromPayload,
  getAllUpcomingFood,
  getBeerBySlug,
  getCombinedUpcomingFood,
  getComingSoonBeers,
  getMenuByUrl,
  getMenuByUrlFresh,
  getMenusByLocation,
  getPublishedMenuUrls,
  getUpcomingEventsFromPayload,
  getUpcomingFoodFromPayload,
  getWeeklyHoursWithHolidays,
} from '@/lib/utils/payload-api'

beforeEach(() => {
  find.mockReset()
  findGlobal.mockReset()
})

function beersQuery() {
  return find.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .find((args) => args.collection === 'beers')
}

function menusQuery() {
  return find.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .find((args) => args.collection === 'menus')
}

describe('Payload query shape for cacheable beer lists', () => {
  it('includes location update timestamps so cleaning edits reach menu displays', async () => {
    find.mockResolvedValue({ docs: [] })
    await getMenuByUrl('lawrenceville-draft')

    expect(menusQuery()?.populate).toMatchObject({
      locations: { linesLastCleaned: true, updatedAt: true },
    })
  })

  it('getAllBeersFromPayload drops the reviews join and 3D label uploads', async () => {
    find.mockResolvedValue({ docs: [] })
    await getAllBeersFromPayload()

    const query = beersQuery()
    expect(query).toBeTruthy()
    expect(query?.joins).toBe(false)

    const select = query?.select as Record<string, boolean> | undefined
    expect(select?.name).toBe(true)
    expect(select?.slug).toBe(true)
    expect(select?.image).toBe(true)
    expect(select?.positiveReviews).toBeUndefined()
    expect(select?.reviews).toBeUndefined()
    expect(select?.labelBase).toBeUndefined()
    expect(select?.labelMetalness).toBeUndefined()
    expect(select?.labelVideo).toBeUndefined()
    const populate = query?.populate as { styles?: { name?: boolean }; media?: { url?: boolean } }
    expect(populate?.styles?.name).toBe(true)
    expect(populate?.media?.url).toBe(true)
  })

  it('getMenusByLocation populates beers without positiveReviews', async () => {
    find.mockImplementation(async (args: { collection: string }) => {
      if (args.collection === 'locations') {
        return { docs: [{ id: 'loc-1', slug: 'lawrenceville' }] }
      }
      return { docs: [] }
    })
    await getMenusByLocation('lawrenceville')

    const query = menusQuery()
    const populate = query?.populate as { beers?: Record<string, boolean> } | undefined
    expect(populate?.beers?.name).toBe(true)
    expect(populate?.beers?.canSingle).toBe(true)
    expect(populate?.beers?.positiveReviews).toBeUndefined()
    expect(populate?.beers?.labelBase).toBeUndefined()
  })
})

describe('public fetchers read as an anonymous visitor', () => {
  // Every Local API call a fetcher makes, with the collections/globals it hit.
  function localApiCalls() {
    return [...find.mock.calls, ...findGlobal.mock.calls].map(
      (call) => call[0] as Record<string, unknown>,
    )
  }

  it.each<[string, () => Promise<unknown>, string[]]>([
    ['getAllBeersFromPayload', () => getAllBeersFromPayload(), ['beers']],
    ['getMenusByLocation', () => getMenusByLocation('lawrenceville'), ['locations', 'menus']],
    ['getPublishedMenuUrls', getPublishedMenuUrls, ['menus']],
    ['getMenuByUrl', () => getMenuByUrl('lawrenceville-draft'), ['menus']],
    ['getMenuByUrlFresh', () => getMenuByUrlFresh('lawrenceville-draft'), ['menus']],
    ['getAllLocations', () => getAllLocations(), ['locations']],
    ['getComingSoonBeers', () => getComingSoonBeers(), ['coming-soon']],
    ['fetchGlobal', () => fetchGlobal('site-content'), ['site-content']],
    [
      'getWeeklyHoursWithHolidays',
      () => getWeeklyHoursWithHolidays('loc-1'),
      ['locations', 'holiday-hours'],
    ],
    [
      'getUpcomingEventsFromPayload',
      () => getUpcomingEventsFromPayload('lawrenceville'),
      ['locations', 'events', 'recurring-events'],
    ],
    [
      'getAllUpcomingEventsFromPayload',
      () => getAllUpcomingEventsFromPayload(),
      ['events', 'recurring-events'],
    ],
    [
      'getUpcomingFoodFromPayload',
      () => getUpcomingFoodFromPayload('lawrenceville'),
      ['locations', 'food'],
    ],
    [
      'getCombinedUpcomingFood',
      () => getCombinedUpcomingFood('lawrenceville'),
      ['locations', 'food', 'food-vendors'],
    ],
    ['getAllDistributorsGeoJSON', () => getAllDistributorsGeoJSON(), ['distributors']],
    ['getActiveFAQs', () => getActiveFAQs(), ['faqs']],
  ])('%s passes overrideAccess: false on every call', async (_name, run, targets) => {
    find.mockImplementation(async (args: { collection: string }) =>
      args.collection === 'locations'
        ? { docs: [{ id: 'loc-1', slug: 'lawrenceville', timezone: 'America/New_York' }] }
        : { docs: [] },
    )
    findGlobal.mockResolvedValue({ beers: [] })

    await run()

    const calls = localApiCalls()
    const hit = new Set(calls.map((args) => (args.collection ?? args.slug) as string))
    expect([...hit].sort()).toEqual([...targets].sort())
    for (const args of calls) {
      expect(args, String(args.collection ?? args.slug)).toMatchObject({ overrideAccess: false })
    }
  })
})

describe('getBeerBySlug reads as an anonymous visitor', () => {
  it('returns null for a draft beer (access hides it) so the page 404s', async () => {
    // canReadBeers limits anonymous reads to published beers, so a draft slug
    // comes back with no docs.
    find.mockResolvedValue({ docs: [] })

    await expect(getBeerBySlug('draft-beer')).resolves.toBeNull()

    expect(find).toHaveBeenCalledTimes(1)
    expect(find.mock.calls[0][0]).toMatchObject({ collection: 'beers', overrideAccess: false })
  })

  it('serves only beer-reviews docs, never the legacy positiveReviews JSON', async () => {
    const legacy = [{ username: 'Old', url: 'https://untappd.com/checkin/legacy' }]
    find.mockImplementation(async (args: { collection: string }) =>
      args.collection === 'beers'
        ? { docs: [{ id: 'beer-1', slug: 'published-beer', positiveReviews: legacy }] }
        : { docs: [] },
    )

    const beer = await getBeerBySlug('published-beer')

    expect(unstableCache).toHaveBeenCalledWith(
      expect.any(Function),
      ['beer-published-beer'],
      expect.objectContaining({
        tags: expect.arrayContaining(['beer-reviews', 'reviews-published-beer']),
      }),
    )
    expect(beer?.positiveReviews).toEqual([])
    const calls = find.mock.calls.map((call) => call[0] as Record<string, unknown>)
    expect(calls.map((args) => args.collection)).toEqual(['beers', 'beer-reviews'])
    for (const args of calls) {
      expect(args, String(args.collection)).toMatchObject({ overrideAccess: false })
    }
  })
})

describe('cold public read budgets', () => {
  it('reads a menu, a beer with reviews and the distributor map in four bounded queries without count requests', async () => {
    find.mockImplementation(async ({ collection }) => ({
      docs: collection === 'beers' ? [{ id: 'b1', slug: 'akko' }] : [],
    }))
    await Promise.all([getMenuByUrl('l-cans'), getBeerBySlug('akko'), getAllDistributorsGeoJSON()])
    expect(find).toHaveBeenCalledTimes(4)
    for (const [args] of find.mock.calls) {
      expect(args.pagination, args.collection).toBe(false)
      expect(args.limit, args.collection).toBeGreaterThan(0)
    }
  })

  it('projects only map data while retaining international addresses and coordinates', async () => {
    const row = {
      id: 'd1',
      name: 'Shop',
      location: [4.9, 52.4],
      address: 'Street 1',
      city: 'Amsterdam',
      country: 'NL',
      customerType: 'Retail',
      phone: 'private',
    }
    find.mockImplementation(async ({ select }) => ({
      docs: [
        { id: row.id, ...Object.fromEntries(Object.entries(row).filter(([key]) => select[key])) },
      ],
    }))
    const { features } = await getAllDistributorsGeoJSON()
    expect(features[0]).toMatchObject({
      geometry: { coordinates: [4.9, 52.4] },
      properties: {
        uniqueId: 'd1',
        Name: 'Shop',
        address: 'Street 1, Amsterdam, Netherlands',
        customerType: 'Retail',
      },
    })
    expect(find.mock.calls[0][0].select).not.toHaveProperty('phone')
  })

  it('keeps the location lookup for upcoming events free of relationship expansion', async () => {
    find.mockResolvedValue({ docs: [] })
    await getUpcomingEventsFromPayload('missing', 3)
    expect(find).toHaveBeenCalledTimes(1)
    expect(find.mock.calls[0][0]).toMatchObject({ depth: 0, pagination: false, limit: 1 })
  })
})

describe('menu data cache', () => {
  it('keeps a menu until its tags are invalidated, with a one-hour fallback', async () => {
    unstableCache.mockClear()
    await getMenuByUrl('l-draft').catch(() => null)

    // 'kiosk-menus' is the tag only this kiosk-facing cache carries, so the
    // revalidation plugin can hard-expire it without touching public pages.
    expect(unstableCache).toHaveBeenCalledWith(expect.any(Function), ['menu-url-l-draft'], {
      tags: ['kiosk-menus', 'menu-l-draft'],
      revalidate: 3600,
    })
  })
})

it('keeps the full food hub window and deduplicates vendors only within a location', async () => {
  const state = vi.mocked(getRecurringFoodState)
  const original = state.getMockImplementation()!
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-01T16:00:00Z'))
  const locations = [
    { id: 'loc-1', slug: 'lawrenceville' },
    { id: 'loc-2', slug: 'zelienople' },
  ]
  try {
    state.mockImplementation(async (_payload, { year }) => ({
      year: year!,
      usingLegacyData: false,
      exclusions: {},
      schedules: Object.fromEntries(
        locations.map(({ id }) => [
          id,
          {
            monday: {
              first: 'vendor-1',
              second: 'vendor-1',
              third: 'vendor-1',
              fourth: 'vendor-1',
              fifth: 'vendor-1',
            },
          },
        ]),
      ),
    }))
    find.mockImplementation(async ({ collection, where }) => {
      switch (collection) {
        case 'locations':
          return { docs: locations.filter((location) => location.slug === where.slug.equals) }
        case 'food-vendors':
          return { docs: [{ id: 'vendor-1', name: 'Vendor' }] }
        case 'food':
          return {
            docs: [
              {
                id: 'individual-1',
                date: '2026-09-07T12:00:00Z',
                location: 'loc-1',
                vendor: 'vendor-1',
              },
            ],
          }
        default:
          return { docs: [] }
      }
    })

    const food = await getAllUpcomingFood(locations)
    expect(food.filter((entry) => entry.date.startsWith('2026-09-07'))).toEqual([
      expect.objectContaining({ id: 'individual-1' }),
      expect.objectContaining({ location: 'loc-2', isRecurring: true }),
    ])
    expect(food.filter((entry) => entry.location === 'loc-2')).toHaveLength(13)
    expect(food.at(-1)?.date).toBe('2026-11-30')
  } finally {
    state.mockImplementation(original)
    vi.useRealTimers()
  }
})

it('keeps the current Pittsburgh vendor when UTC has entered the next schedule year', async () => {
  const state = vi.mocked(getRecurringFoodState)
  const original = state.getMockImplementation()!
  vi.stubEnv('TZ', 'UTC')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-01T02:00:00Z'))
  try {
    state.mockImplementation(async (_payload, { year }) => ({
      year: year!,
      usingLegacyData: false,
      exclusions: {},
      schedules: { 'loc-1': { thursday: { fifth: year === 2026 ? 'vendor-1' : null } } },
    }))
    find.mockImplementation(async ({ collection }) => ({
      docs:
        collection === 'locations'
          ? [{ id: 'loc-1', slug: 'lawrenceville' }]
          : collection === 'food-vendors'
            ? [{ id: 'vendor-1', name: 'Vendor' }]
            : [],
    }))
    expect(await getCombinedUpcomingFood('lawrenceville')).toEqual([
      expect.objectContaining({
        date: '2026-12-31',
        vendor: expect.objectContaining({ id: 'vendor-1' }),
      }),
    ])
  } finally {
    state.mockImplementation(original)
    vi.useRealTimers()
    vi.unstubAllEnvs()
  }
})

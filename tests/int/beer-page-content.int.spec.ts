import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GlassType, type Beer } from '@/lib/types/beer'
import { BeerPageContent } from '@/components/beer/beer-page-content'
import BeerCatalogPage from '@/src/app/(frontend)/beer/page'
import { getAllBeers } from '@/lib/utils/payload-beers'
import { toBeerCatalogItem } from '@/lib/utils/beer-catalog'

const queryState = vi.hoisted(() => ({
  suspend: false,
  search: '',
  availability: 'cans',
  style: 'all',
  tag: 'all',
  setSearch: vi.fn(),
  setAvailability: vi.fn(),
  setStyle: vi.fn(),
  setTag: vi.fn(),
}))

const locationState = vi.hoisted(() => ({
  currentLocation: 'lawrenceville',
  setLocation: vi.fn(),
}))

vi.mock('nuqs', () => ({
  parseAsString: { withDefault: () => ({}) },
  useQueryState: (key: string) => {
    if (queryState.suspend) throw new Promise<never>(() => {})
    const states = {
      q: [queryState.search, queryState.setSearch],
      avail: [queryState.availability, queryState.setAvailability],
      style: [queryState.style, queryState.setStyle],
      tag: [queryState.tag, queryState.setTag],
    }
    return states[key as keyof typeof states]
  },
}))

vi.mock('@/lib/utils/payload-beers', () => ({ getAllBeers: vi.fn() }))
vi.mock('@/lib/utils/payload-api', () => ({ getAllLocations: vi.fn(async () => []) }))
vi.mock('@/lib/seo/resolve-metadata', () => ({ buildPageMetadata: vi.fn() }))
vi.mock('@/lib/utils/site-seo', () => ({
  getHubIntro: vi.fn(async () => 'Fresh cans, draft pours, and the full archive.'),
}))

vi.mock('@/components/beer/beer-card', () => ({
  BeerCard: ({ beer }: { beer: Beer }) => createElement('article', null, beer.name),
}))
vi.mock('@/components/motion', () => ({
  PageTransition: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('@/components/ui/page-breadcrumbs', () => ({ PageBreadcrumbs: () => null }))
vi.mock('@/components/location/location-provider', () => ({
  useLocationContext: () => ({
    currentLocation: locationState.currentLocation,
    setLocation: locationState.setLocation,
    isClient: true,
    locations: [
      { id: 'lawrenceville', slug: 'lawrenceville', name: 'Lawrenceville' },
      { id: 'zelienople', slug: 'zelienople', name: 'Zelienople' },
    ],
  }),
}))

const beer: Beer = {
  variant: 'lupula',
  name: 'Lupula',
  type: 'Hazy IPA',
  tag: 'Lupula Series',
  abv: 7,
  glass: GlassType.PINT,
  description: 'Tropical and bright.',
  glutenFree: false,
  image: false,
  pricing: {},
  availability: {
    tap: '4',
    cansAvailable: true,
    lawrenceville: { tap: '4', cansAvailable: true },
  },
}

const otherLocationBeer: Beer = {
  ...beer,
  variant: 'zelie-lager',
  name: 'Zelie Lager',
  availability: {
    tap: '2',
    cansAvailable: true,
    zelienople: { tap: '2', cansAvailable: true },
  },
}

/** Restrict card assertions to the catalog grid. */
const card = { selector: 'article' }

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  queryState.suspend = false
  queryState.search = ''
  queryState.availability = 'cans'
  queryState.style = 'all'
  queryState.tag = 'all'
  locationState.currentLocation = 'lawrenceville'
})

describe('BeerPageContent filters', () => {
  it('uses the shared segmented choice pattern and labeled form controls', () => {
    render(createElement(BeerPageContent, { beers: [beer] }))

    expect(screen.getByRole('searchbox', { name: 'Search beers' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Filter by beer style' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Filter by beer series' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Choose location' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Filter by availability' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'In cans' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
  })

  it('pins only search and location while scrolling; other filters scroll away (#335)', () => {
    render(createElement(BeerPageContent, { beers: [beer] }))
    const pinned = (el: HTMLElement) => el.closest('.sticky')

    expect(pinned(screen.getByRole('searchbox', { name: 'Search beers' }))).toBeTruthy()
    expect(pinned(screen.getByRole('group', { name: 'Choose location' }))).toBeTruthy()
    expect(pinned(screen.getByRole('group', { name: 'Filter by availability' }))).toBeNull()
    expect(pinned(screen.getByRole('combobox', { name: 'Filter by beer style' }))).toBeNull()
    expect(pinned(screen.getByRole('combobox', { name: 'Filter by beer series' }))).toBeNull()
  })

  it('keeps availability changes wired to shareable URL state', () => {
    render(createElement(BeerPageContent, { beers: [beer] }))

    fireEvent.click(screen.getByRole('button', { name: 'All' }))

    expect(queryState.setAvailability).toHaveBeenCalledOnce()
    expect(queryState.setAvailability).toHaveBeenCalledWith('all')
  })

  it('writes style and series choices to the URL and clears their default values', () => {
    render(createElement(BeerPageContent, { beers: [beer] }))
    const style = screen.getByRole('combobox', { name: 'Filter by beer style' })
    const series = screen.getByRole('combobox', { name: 'Filter by beer series' })
    fireEvent.change(style, { target: { value: 'Hazy IPA' } })
    fireEvent.change(series, { target: { value: 'Lupula Series' } })
    expect(queryState.setStyle).toHaveBeenLastCalledWith('Hazy IPA')
    expect(queryState.setTag).toHaveBeenLastCalledWith('Lupula Series')
    fireEvent.change(style, { target: { value: 'all' } })
    fireEvent.change(series, { target: { value: 'all' } })
    expect(queryState.setStyle).toHaveBeenLastCalledWith(null)
    expect(queryState.setTag).toHaveBeenLastCalledWith(null)
  })

  it('filters availability against the selected location', () => {
    queryState.availability = 'tap'

    const { rerender } = render(
      createElement(BeerPageContent, { beers: [beer, otherLocationBeer] }),
    )

    expect(screen.getByText('Lupula', card)).toBeTruthy()
    expect(screen.queryByText('Zelie Lager', card)).toBeNull()

    locationState.currentLocation = 'zelienople'
    rerender(createElement(BeerPageContent, { beers: [beer, otherLocationBeer] }))

    expect(screen.queryByText('Lupula', card)).toBeNull()
    expect(screen.getByText('Zelie Lager', card)).toBeTruthy()
  })

  it('filters cans against the selected location', () => {
    queryState.availability = 'cans'

    render(createElement(BeerPageContent, { beers: [beer, otherLocationBeer] }))

    expect(screen.getByText('Lupula', card)).toBeTruthy()
    expect(screen.queryByText('Zelie Lager', card)).toBeNull()
  })
})

function catalog(count: number): Beer[] {
  return Array.from({ length: count }, (_, index) => ({
    ...beer,
    variant: `beer-${index + 1}`,
    name: `Beer ${index + 1}`,
    recipe: index + 1,
    availability: {
      lawrenceville: { tap: '1', cansAvailable: true },
      zelienople: { tap: '1', cansAvailable: true },
    },
  }))
}

describe('Beer catalog server rendering', () => {
  it('preserves the heading, intro, complete index, and schema outside the limited grid', async () => {
    const beers = catalog(55)
    const archived: Beer = { ...beer, variant: 'old-ale', name: 'Old Ale', availability: {} }
    const hidden: Beer = {
      ...beer,
      variant: 'secret',
      name: 'Secret Beer',
      availability: { hideFromSite: true },
    }
    vi.mocked(getAllBeers).mockResolvedValue([...beers, archived, hidden])
    queryState.suspend = true

    const html = renderToStaticMarkup(await BeerCatalogPage())
    const document = new DOMParser().parseFromString(html, 'text/html')
    const heading = document.querySelector('h1')
    expect(heading?.textContent).toBe('Our Beers')
    expect(heading?.parentElement?.className).toContain('text-center')
    expect(document.body.textContent).toContain('Fresh cans, draft pours, and the full archive.')
    expect(document.querySelectorAll('article')).toHaveLength(24)
    expect(document.querySelector('details')?.hasAttribute('open')).toBe(false)
    expect(document.querySelector('summary')?.textContent).toBe('All beers (56)')

    const links = Array.from(document.querySelectorAll('details a'))
    const expected = [...beers, archived].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    expect(links.map((link) => link.textContent)).toEqual(expected.map((item) => item.name))
    expect(links.find((link) => link.textContent === 'Old Ale')?.getAttribute('href')).toBe(
      '/beer/old-ale',
    )
    expect(html).not.toContain('Secret Beer')

    const schema = JSON.parse(
      document.querySelector('script[type="application/ld+json"]')!.textContent!,
    )
    expect(schema.numberOfItems).toBe(56)
    expect(schema.itemListElement).toHaveLength(56)
    expect(
      schema.itemListElement.some((item: { url: string }) => item.url.endsWith('/old-ale')),
    ).toBe(true)
  })

  it('pins alphabetical collation independently of browser locale', async () => {
    vi.mocked(getAllBeers).mockResolvedValue(catalog(3))
    const compare = vi.spyOn(String.prototype, 'localeCompare')
    try {
      renderToStaticMarkup(await BeerCatalogPage())
      expect(compare).toHaveBeenCalled()
      for (const call of compare.mock.calls) expect(call[1]).toBe('en')
    } finally {
      compare.mockRestore()
    }
  })
})

describe('Beer catalog projection', () => {
  it('keeps 200 searchable cards within 100 KiB of uncompressed client data', () => {
    const cards = catalog(200).map((item) =>
      toBeerCatalogItem({
        ...item,
        image: `https://blob.example.com/media/${item.variant}-500x500.webp`,
        description: 'Citrus, pineapple and mango. A bright, soft finish. '.repeat(2),
        untappdRating: 4.25,
        positiveReviews: [{ username: 'reviewer', rating: 5, text: 'Great beer! '.repeat(40) }],
        pricing: { draftPrice: 7, halfPour: 4 },
      }),
    )
    expect(Buffer.byteLength(JSON.stringify(cards))).toBeLessThan(100 * 1024)
  })

  it('preserves card and filter data without sending reviews, pricing, or legacy availability', () => {
    const projected = toBeerCatalogItem({
      ...beer,
      recipe: 123,
      untappdRating: 4.25,
      topBeerDrops: 'https://example.com/lupula',
      options: 'Internal options',
      positiveReviews: [{ username: 'reviewer', rating: 5, text: 'Review body' }],
      pricing: { draftPrice: 7 },
      availability: {
        tap: '4',
        cansAvailable: true,
        lawrenceville: { tap: '4', cansAvailable: true, singleCanAvailable: true },
        zelienople: { cansAvailable: false },
      },
    })

    expect(projected).toEqual({
      variant: 'lupula',
      name: 'Lupula',
      type: 'Hazy IPA',
      tag: 'Lupula Series',
      abv: 7,
      description: 'Tropical and bright.',
      image: false,
      recipe: 123,
      untappdRating: 4.25,
      topBeerDrops: 'https://example.com/lupula',
      availability: {
        lawrenceville: { tap: '4', cansAvailable: true },
        zelienople: { tap: undefined, cansAvailable: false },
      },
    })
  })

  it('keeps projected per-location availability usable by the filters', () => {
    render(
      createElement(BeerPageContent, {
        beers: [toBeerCatalogItem(beer), toBeerCatalogItem(otherLocationBeer)],
      }),
    )

    expect(screen.getByText('Lupula', card)).toBeTruthy()
    expect(screen.queryByText('Zelie Lager', card)).toBeNull()
  })
})

describe('BeerPageContent progressive loading', () => {
  it('renders 24 cards in recipe order, then loads batches without replacing existing cards', () => {
    render(createElement(BeerPageContent, { beers: catalog(55) }))

    const firstCard = screen.getAllByRole('article')[0]
    expect(firstCard.textContent).toBe('Beer 55')
    expect(screen.getAllByRole('article')).toHaveLength(24)
    expect(screen.getByRole('status').textContent).toBe('Showing 24 of 55 beers')
    const loadMore = screen.getByRole('button', { name: 'Load more beers' })
    expect(document.getElementById(loadMore.getAttribute('aria-controls')!)).toBeTruthy()

    fireEvent.click(loadMore)
    expect(screen.getAllByRole('article')).toHaveLength(48)
    expect(screen.getAllByRole('article')[0]).toBe(firstCard)
    expect(screen.getByRole('status').textContent).toBe('Showing 48 of 55 beers')

    fireEvent.click(loadMore)
    expect(screen.getAllByRole('article')).toHaveLength(55)
    expect(screen.getByRole('status').textContent).toBe('Showing 55 of 55 beers')
    expect(screen.getByRole('button', { name: 'All beers loaded' }).hasAttribute('disabled')).toBe(
      true,
    )
  })

  it.each([
    [0, 'Showing 0 of 0 beers'],
    [1, 'Showing 1 of 1 beer'],
    [24, 'Showing 24 of 24 beers'],
  ] as const)('does not offer loading for a catalog of size %i', (count, status) => {
    render(createElement(BeerPageContent, { beers: catalog(count) }))

    expect(screen.queryAllByRole('article')).toHaveLength(count)
    expect(screen.queryByRole('button', { name: /Load more beers|All beers loaded/ })).toBeNull()
    expect(screen.getByRole('status').textContent).toBe(status)
    if (count === 0) {
      expect(screen.getByText('No Beers Found')).toBeTruthy()
    }
  })

  it('searches descriptions throughout the catalog before limiting the cards', () => {
    const beers = catalog(55)
    beers[0].description = 'Unique pineapple tasting note'
    const { rerender } = render(createElement(BeerPageContent, { beers }))

    expect(screen.queryByText('Beer 1', card)).toBeNull()
    queryState.search = 'PINEAPPLE'
    rerender(createElement(BeerPageContent, { beers }))

    expect(screen.getByText('Beer 1', card)).toBeTruthy()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('Showing 1 of 1 beer')
  })

  it.each(['style', 'tag'] as const)('filters %s across beers beyond the first batch', (filter) => {
    const beers = catalog(55)
    if (filter === 'style') {
      beers[0].type = 'Lager'
    } else {
      beers[0].tag = 'Archived Series'
    }
    queryState[filter] = filter === 'style' ? 'Lager' : 'Archived Series'

    render(createElement(BeerPageContent, { beers }))

    expect(screen.getAllByRole('article').map((element) => element.textContent)).toEqual(['Beer 1'])
  })

  it.each(['search', 'availability', 'style', 'tag', 'location'])(
    'resets the visible batch on %s changes, including switching back',
    (filter) => {
      const beers = catalog(55)
      const { rerender } = render(createElement(BeerPageContent, { beers }))
      const firstCard = screen.getAllByRole('article')[0]
      fireEvent.click(screen.getByRole('button', { name: 'Load more beers' }))

      const updateFilter = (changed: boolean) => {
        switch (filter) {
          case 'search':
            queryState.search = changed ? 'Beer' : ''
            break
          case 'availability':
            queryState.availability = changed ? 'all' : 'cans'
            break
          case 'style':
            queryState.style = changed ? 'Hazy IPA' : 'all'
            break
          case 'tag':
            queryState.tag = changed ? 'Lupula Series' : 'all'
            break
          case 'location':
            locationState.currentLocation = changed ? 'zelienople' : 'lawrenceville'
            break
        }
        rerender(createElement(BeerPageContent, { beers }))
      }

      updateFilter(true)
      expect(screen.getAllByRole('article')).toHaveLength(24)
      expect(screen.getAllByRole('article')[0]).toBe(firstCard)
      fireEvent.click(screen.getByRole('button', { name: 'Load more beers' }))
      updateFilter(false)
      expect(screen.getAllByRole('article')).toHaveLength(24)
    },
  )

  it('retains a matching card when filtering removes cards before it', () => {
    const beers = catalog(4)
    const { rerender } = render(createElement(BeerPageContent, { beers }))
    const retained = screen.getByText('Beer 1', card)

    queryState.search = 'Beer 1'
    rerender(createElement(BeerPageContent, { beers }))

    expect(screen.getByText('Beer 1', card)).toBe(retained)
  })
})

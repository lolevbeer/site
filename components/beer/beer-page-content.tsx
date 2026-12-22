/**
 * Beer Page Content Component
 * Client component for interactive beer listing with inline filters.
 * Uses nuqs for URL-based filter persistence (shareable/bookmarkable).
 * The page renders the complete alphabetical index separately on the server.
 */

'use client'

import React, { Suspense, useMemo, useState } from 'react'
import { useQueryState, parseAsString } from 'nuqs'
import type { BeerCatalogItem } from '@/lib/utils/beer-catalog'
import { BeerCard } from '@/components/beer/beer-card'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty'
import { Search, X, Beer as BeerIcon, ChevronDownIcon } from '@/components/icons'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { LocationTabs } from '@/components/location/location-tabs'
import { useLocationContext } from '@/components/location/location-provider'

import { AVAILABILITY_OPTIONS, DEFAULT_AVAILABILITY } from '@/lib/config/beer-filters'

interface BeerPageContentProps {
  beers: BeerCatalogItem[]
}

interface BeerListingProps extends BeerPageContentProps {
  search: string
  availability: string
  selectedType: string
  selectedTag: string
  onSearchChange?: (value: string) => void
  onAvailabilityChange?: (value: string) => void
  onTypeChange?: (type: string) => void
  onTagChange?: (tag: string) => void
  onClear?: () => void
}

const noop = () => {}
const PAGE_SIZE = 24

// Plain option lists need neither a portalled menu nor a positioning runtime.
// Keep the platform picker, including keyboard search and mobile controls.
function CatalogFilter({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string
  all: string
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="relative w-full sm:w-44">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="h-9 w-full appearance-none truncate rounded-md border border-transparent bg-input pl-3 pr-9 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-input/30 dark:hover:bg-input/50"
      >
        <option value="all">{all}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 opacity-50"
      />
    </div>
  )
}

/**
 * Filter controls read the query string, which bails out of static rendering.
 * The catalog itself renders with the default filters so beer names are in
 * the HTML. The suspended child applies `?q=`, style, and availability.
 */
export function BeerPageContent({ beers }: BeerPageContentProps) {
  return (
    <Suspense
      fallback={
        <BeerListing
          beers={beers}
          search=""
          availability={DEFAULT_AVAILABILITY}
          selectedType="all"
          selectedTag="all"
        />
      }
    >
      <BeerPageFiltered beers={beers} />
    </Suspense>
  )
}

function BeerPageFiltered({ beers }: BeerPageContentProps) {
  const [search, setSearch] = useQueryState('q', { defaultValue: '' })
  const [availability, setAvailability] = useQueryState(
    'avail',
    parseAsString.withDefault(DEFAULT_AVAILABILITY),
  )
  const [selectedType, setSelectedType] = useQueryState('style', { defaultValue: 'all' })
  const [selectedTag, setSelectedTag] = useQueryState('tag', { defaultValue: 'all' })

  const handleSearchChange = (value: string) => setSearch(value || null)
  const handleAvailabilityChange = (value: string) =>
    setAvailability(value === DEFAULT_AVAILABILITY ? null : value)
  const handleTypeChange = (type: string) => setSelectedType(type === 'all' ? null : type)
  const handleTagChange = (tag: string) => setSelectedTag(tag === 'all' ? null : tag)
  const clearFilters = () => {
    setSearch(null)
    setAvailability(null)
    setSelectedType(null)
    setSelectedTag(null)
  }

  return (
    <BeerListing
      beers={beers}
      search={search ?? ''}
      availability={availability}
      selectedType={selectedType ?? 'all'}
      selectedTag={selectedTag ?? 'all'}
      onSearchChange={handleSearchChange}
      onAvailabilityChange={handleAvailabilityChange}
      onTypeChange={handleTypeChange}
      onTagChange={handleTagChange}
      onClear={clearFilters}
    />
  )
}

function BeerListing({
  beers,
  search,
  availability,
  selectedType,
  selectedTag,
  onSearchChange = noop,
  onAvailabilityChange = noop,
  onTypeChange = noop,
  onTagChange = noop,
  onClear = noop,
}: BeerListingProps) {
  const { currentLocation } = useLocationContext()
  const filterKey = JSON.stringify([
    search,
    availability,
    selectedType,
    selectedTag,
    currentLocation,
  ])
  const [pagination, setPagination] = useState({ filterKey, limit: PAGE_SIZE })

  // Reset before committing a changed filter, not in an effect after a stale grid paints.
  if (pagination.filterKey !== filterKey) {
    setPagination({ filterKey, limit: PAGE_SIZE })
  }

  const beerTypes = useMemo(() => {
    const types = new Set<string>()
    beers.forEach((beer) => {
      if (beer.type) types.add(beer.type)
    })
    return Array.from(types).sort()
  }, [beers])

  const beerTags = useMemo(() => {
    const tags = new Set<string>()
    beers.forEach((beer) => {
      if (beer.tag) tags.add(beer.tag)
    })
    return Array.from(tags).sort()
  }, [beers])

  const hasActiveFilters =
    search ||
    availability !== DEFAULT_AVAILABILITY ||
    selectedType !== 'all' ||
    selectedTag !== 'all'

  const filteredBeers = useMemo(() => {
    const searchLower = search.toLowerCase()
    const availabilityField =
      availability === 'tap' ? 'tap' : availability === 'cans' ? 'cansAvailable' : null

    const filtered = beers.filter((beer) => {
      if (
        searchLower &&
        !beer.name.toLowerCase().includes(searchLower) &&
        !beer.description?.toLowerCase().includes(searchLower) &&
        !beer.type?.toLowerCase().includes(searchLower)
      ) {
        return false
      }
      if (selectedType && selectedType !== 'all' && beer.type !== selectedType) return false
      if (selectedTag && selectedTag !== 'all' && beer.tag !== selectedTag) return false
      if (availabilityField) {
        const locationAvailability = beer.availability?.[currentLocation]
        // Deliberately per-location only: top-level tap/cansAvailable are the
        // legacy shape and would leak other locations' beers into the filter.
        if (typeof locationAvailability !== 'object' || !locationAvailability[availabilityField]) {
          return false
        }
      }
      return true
    })

    // Sort by recipe number descending, beers without recipe go last
    filtered.sort((a, b) => {
      const recipeA = a.recipe ?? -Infinity
      const recipeB = b.recipe ?? -Infinity
      return recipeB - recipeA
    })

    return filtered
  }, [beers, search, selectedType, selectedTag, availability, currentLocation])

  const visibleBeers = filteredBeers.slice(0, pagination.limit)
  const hasMoreBeers = visibleBeers.length < filteredBeers.length

  return (
    <>
      {/* Only search and location stay pinned: the whole filter stack covered
          ~40% of a phone screen while scrolling (#335). Siblings, not nested,
          because a sticky element stops sticking when its parent scrolls away. */}
      <section
        aria-label="Search and location"
        className="sticky top-16 z-20 glass rounded-lg p-3 mb-3"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search beers"
              placeholder="Search beers"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="pl-9 pr-9"
            />
            {search && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                type="button"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <LocationTabs className="w-full sm:w-auto" />
        </div>
      </section>

      <section aria-label="Beer filters" className="px-3 mb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <SegmentedControl
            aria-label="Filter by availability"
            className="w-full sm:w-auto"
            onValueChange={onAvailabilityChange}
            options={AVAILABILITY_OPTIONS}
            value={availability}
          />

          <CatalogFilter
            label="Filter by beer style"
            all="All Styles"
            options={beerTypes}
            value={selectedType}
            onChange={onTypeChange}
          />

          {beerTags.length > 0 && (
            <CatalogFilter
              label="Filter by beer series"
              all="All Series"
              options={beerTags}
              value={selectedTag}
              onChange={onTagChange}
            />
          )}
        </div>
      </section>

      <div id="beer-catalog-grid">
        {filteredBeers.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
            {visibleBeers.map((beer, index) => (
              <div
                key={beer.variant}
                className="motion-safe:animate-in fade-in-0 slide-in-from-bottom-2 duration-300"
                style={{ animationDelay: `${(index % 5) * 30}ms`, animationFillMode: 'backwards' }}
              >
                <BeerCard
                  headingLevel="h2"
                  beer={beer}
                  variant="minimal"
                  priority={index < 2}
                  showLocation={false}
                />
              </div>
            ))}
          </div>
        ) : (
          <Empty className="border border-dashed border-border/60 rounded-xl p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BeerIcon className="h-6 w-6" />
              </EmptyMedia>
              <EmptyTitle className="text-xl">No Beers Found</EmptyTitle>
              <EmptyDescription className="text-muted-foreground">
                {search && selectedType !== 'all'
                  ? `No ${selectedType} beers matching "${search}"`
                  : search
                    ? `No beers matching "${search}"`
                    : selectedType !== 'all'
                      ? `No ${selectedType} beers available`
                      : 'No beers match your current filters'}
              </EmptyDescription>
            </EmptyHeader>
            {hasActiveFilters && (
              <EmptyContent>
                <Button variant="outline" onClick={onClear}>
                  Clear all filters
                </Button>
              </EmptyContent>
            )}
          </Empty>
        )}
      </div>

      <div className="mt-6 flex flex-col items-center gap-3">
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="text-sm text-muted-foreground"
        >
          Showing {visibleBeers.length} of {filteredBeers.length}{' '}
          {filteredBeers.length === 1 ? 'beer' : 'beers'}
        </p>
        {filteredBeers.length > PAGE_SIZE && (
          <Button
            type="button"
            variant="outline"
            aria-controls="beer-catalog-grid"
            disabled={!hasMoreBeers}
            onClick={() => setPagination({ filterKey, limit: pagination.limit + PAGE_SIZE })}
          >
            {hasMoreBeers ? 'Load more beers' : 'All beers loaded'}
          </Button>
        )}
      </div>
    </>
  )
}

/**
 * Beer card for the catalog and taproom page grids.
 */

'use client'

import React from 'react'
import Link from 'next/link'
import { Beer } from '@/lib/types/beer'
import { Badge } from '@/components/ui/badge'
import { BeerImage } from './beer-image'
import { formatAbv, getBeerSlug } from '@/lib/utils/formatters'
import { trackBeerView } from '@/lib/analytics/events'
import { TopBeerDropsLink } from '@/components/beer/top-beer-drops-link'
import { UntappdRating } from '@/components/beer/untappd-rating'
import { MotionCard } from '@/components/motion'

type MinimalBeer = Pick<
  Beer,
  'variant' | 'name' | 'type' | 'abv' | 'image' | 'availability' | 'untappdRating' | 'topBeerDrops'
>

interface BeerCardProps {
  beer: MinimalBeer
  priority?: boolean
  headingLevel?: 'h2' | 'h3'
}

export const BeerCard = React.memo(function BeerCard({
  beer,
  priority = false,
  headingLevel: Heading = 'h3',
}: BeerCardProps) {
  // Don't show beer if it's hidden from site
  if (beer.availability.hideFromSite) {
    return null
  }

  return (
    <MotionCard>
      {/* Stretched link, not a wrapper: this card contains its own anchor (the
          Top Beer Drops icon), and nesting it inside an <a> is invalid. See
          BeerLinkWrapper for the same pattern. */}
      <div className="group relative flex flex-col cursor-pointer transition-transform duration-200">
        <div className="relative h-44 md:h-64 w-full flex-shrink-0 mb-4 transition-transform duration-200">
          {/* Both grids have two phone columns, 32px of page padding and
              a 24px gap. Lazy tiles can use their actual laid-out width. */}
          <BeerImage
            beer={beer}
            className="w-full h-full"
            sizes="(min-width: 1536px) 282px, (min-width: 768px) 231px, (min-width: 640px) 292px, calc(50vw - 28px)"
            priority={priority}
          />
        </div>
        <div>
          <Heading className="text-xl font-semibold text-center mb-2">{beer.name}</Heading>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <UntappdRating rating={beer.untappdRating} />
            <Badge variant="outline" className="text-xs">
              {beer.type}
            </Badge>
            {beer.abv > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatAbv(beer.abv)}
              </span>
            )}
            {beer.topBeerDrops && (
              <TopBeerDropsLink
                url={beer.topBeerDrops}
                beerName={beer.name}
                className="h-6 w-6 text-foreground hover:text-primary transition-colors"
              />
            )}
          </div>
        </div>
        <Link
          href={`/beer/${getBeerSlug(beer)}`}
          prefetch={false}
          onClick={() => trackBeerView(beer.name, beer.type)}
          aria-label={beer.name}
          className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        />
      </div>
    </MotionCard>
  )
})

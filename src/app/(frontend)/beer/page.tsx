/**
 * Beer Listing Page
 * Server component that displays all available beers with filtering and search
 */

import { Metadata } from 'next'
import Link from 'next/link'
import { BeerPageContent } from '@/components/beer/beer-page-content'
import { getAllBeers } from '@/lib/utils/payload-beers'
import { JsonLd } from '@/components/seo/json-ld'
import { generateBeerListSchema } from '@/lib/utils/product-schema'
import { beersDescription, locationKeywords } from '@/lib/utils/seo'
import { getAllLocations } from '@/lib/utils/payload-api'
import { buildPageMetadata } from '@/lib/seo/resolve-metadata'
import { getHubIntro } from '@/lib/utils/site-seo'
import { toBeerCatalogItem } from '@/lib/utils/beer-catalog'
import { BeerCatalogIndex } from '@/components/beer/beer-catalog-index'
import { PageBreadcrumbs } from '@/components/ui/page-breadcrumbs'
import { HubIntro } from '@/components/ui/hub-intro'
import { PageTransition } from '@/components/motion'

// ISR: Revalidate every hour as fallback (on-demand revalidation handles immediate updates)
export const revalidate = 3600

export async function generateMetadata(): Promise<Metadata> {
  const locations = await getAllLocations()
  const description = beersDescription(locations)
  return buildPageMetadata({
    fallbackTitle: 'Our Beers',
    fallbackDescription: description,
    canonicalPath: '/beer',
    fallbackKeywords: [
      'craft beer',
      'brewery',
      'Pittsburgh beer',
      'IPA',
      'stout',
      'lager',
      'DIPA',
      'Hazy IPA',
      ...locationKeywords(locations),
    ],
    hubKey: 'beer',
  })
}

export default async function BeerPage() {
  const [allBeers, intro] = await Promise.all([getAllBeers(), getHubIntro('beer')])

  // Filter out beers that should be hidden
  const availableBeers = allBeers.filter((beer) => !beer.availability?.hideFromSite)

  // Generate ItemList schema for SEO
  const beerListSchema = generateBeerListSchema(availableBeers)

  return (
    <>
      {/* JSON-LD structured data for beer collection */}
      <JsonLd data={beerListSchema} />
      <PageTransition>
        <div className="container mx-auto px-4 py-8">
          <PageBreadcrumbs className="mb-6" />
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold tracking-tight">Our Beers</h1>
            <HubIntro text={intro} />
            <p className="mt-3 text-muted-foreground text-balance">
              Looking for cans or draft near you?{' '}
              <Link
                href="/beer-map"
                prefetch={false}
                className="text-primary font-medium hover:underline"
              >
                Find Our Beer on the map
              </Link>
              .
            </p>
          </div>
          <BeerPageContent beers={availableBeers.map(toBeerCatalogItem)} />
          <BeerCatalogIndex beers={availableBeers} />
        </div>
      </PageTransition>
    </>
  )
}

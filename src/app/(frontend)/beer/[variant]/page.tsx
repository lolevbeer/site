import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  getAllBeersFromPayload,
  getAllLocations,
  getBeerBySlug,
  getCansMenu,
  getDraftMenu,
} from '@/lib/utils/payload-api'
import { BeerDetails, type BeerAvailability } from '@/components/beer/beer-details'
import { extractProductRefFromMenuItem, menuItemHasBeer } from '@/lib/utils/menu-item-utils'
import { JsonLd } from '@/components/seo/json-ld'
import { PageTransition } from '@/components/motion'
import { generateProductSchema } from '@/lib/utils/product-schema'
import { generateBreadcrumbSchema, generateWebPageSchema } from '@/lib/utils/breadcrumb-schema'
import { buildPageMetadata } from '@/lib/seo/resolve-metadata'
import { ogCardImages } from '@/lib/og/paths'
import { fallbackBeerDescription } from '@/lib/seo/beer-description'

interface BeerPageProps {
  params: Promise<{
    variant: string
  }>
}

export async function generateMetadata({ params }: BeerPageProps): Promise<Metadata> {
  const { variant } = await params

  // Let Payload/DB errors reach error.tsx instead of looking like a 404.
  const beer = await getBeerBySlug(variant)

  if (!beer || beer.hideFromSite) {
    return {
      title: 'Beer Not Found',
    }
  }

  const styleName = typeof beer.style === 'string' ? beer.style : beer.style?.name || ''
  const description =
    (typeof beer.description === 'string' ? beer.description.trim() : '') ||
    fallbackBeerDescription({ name: beer.name, abv: beer.abv, style: styleName, hops: beer.hops })

  const pageTitle = styleName ? `${beer.name} • ${styleName}` : beer.name
  const seo = beer.seo

  return buildPageMetadata({
    fallbackTitle: pageTitle,
    fallbackDescription: description,
    canonicalPath: `/beer/${beer.slug}`,
    seo,
    fallbackOgImages: ogCardImages('beer', beer.slug, beer.name),
  })
}

// Keep the catalog's first ten warm, plus every beer linked from the selected
// taproom menus. Archived beers still use on-demand ISR rather than growing
// the build with the full history of the brewery.
export async function generateStaticParams() {
  const [beers, menus] = await Promise.all([getAllBeersFromPayload(), loadTaproomMenus()])
  const listed = new Set<string>()
  for (const { draft, cans } of menus) {
    for (const menu of [draft, cans]) {
      for (const item of menu?.items ?? []) {
        const ref = extractProductRefFromMenuItem(item)
        if (ref?.relationTo === 'beers') listed.add(ref.id)
      }
    }
  }
  // Only the anonymous catalog supplies slugs: never generate a route for a
  // hidden or unpublished relationship, even if a menu still holds its ID.
  return beers
    .filter((beer, index) => index < 10 || listed.has(beer.id))
    .map((beer) => ({ variant: beer.slug }))
}

// Enable ISR with 1 hour revalidation
export const revalidate = 3600

/**
 * Taprooms whose website draft/cans menu lists this beer, from the same
 * cached per-location getters the taproom pages use.
 *
 * "On tap" means on the taproom's *selected* website menu (getDraftMenu /
 * getCansMenu); a beer that is only on some other published menu counts as
 * not available. The page's InStock/OutOfStock JSON-LD uses the same rule.
 *
 * Menu errors propagate (like getBeerBySlug's): error.tsx renders and ISR
 * keeps serving the last good page instead of caching a degraded one for the
 * full revalidate window.
 */
async function loadTaproomMenus() {
  const locations = (await getAllLocations()).filter((loc): loc is typeof loc & { slug: string } =>
    Boolean(loc.slug),
  )
  return Promise.all(
    locations.map(async ({ name, slug }) => {
      const [draft, cans] = await Promise.all([getDraftMenu(slug), getCansMenu(slug)])
      return { place: { name, slug }, draft, cans }
    }),
  )
}

export default async function BeerPage({ params }: BeerPageProps) {
  const { variant } = await params

  // Let Payload/DB errors reach error.tsx instead of looking like a 404.
  const beer = await getBeerBySlug(variant)
  if (!beer || beer.hideFromSite) notFound()

  const availability: BeerAvailability = { tap: [], cans: [] }
  for (const { place, draft, cans } of await loadTaproomMenus()) {
    if (draft?.items?.some((item) => menuItemHasBeer(item, beer.id))) availability.tap.push(place)
    if (cans?.items?.some((item) => menuItemHasBeer(item, beer.id))) availability.cans.push(place)
  }
  const inStock = availability.tap.length + availability.cans.length > 0
  const productSchema = generateProductSchema(beer, { inStock })
  const webPageSchema = generateWebPageSchema({
    name: beer.name,
    path: `/beer/${beer.slug}`,
    dateModified: beer.updatedAt,
  })
  const breadcrumbSchema = generateBreadcrumbSchema([
    { label: 'Home', href: '/' },
    { label: 'Beer', href: '/beer' },
    { label: beer.name, href: `/beer/${beer.slug}` },
  ])

  return (
    <>
      {/* Add Product JSON-LD for SEO */}
      <JsonLd data={productSchema} />
      <JsonLd data={webPageSchema} />
      <JsonLd data={breadcrumbSchema} />

      <PageTransition>
        <div className="container mx-auto px-4 py-8 max-w-4xl">
          <BeerDetails beer={beer} availability={availability} />
        </div>
      </PageTransition>
    </>
  )
}

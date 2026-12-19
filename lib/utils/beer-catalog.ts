import type { Beer, BeerAvailability } from '@/lib/types/beer'

/** Only the fields used by the catalog's cards, search, filters, and ordering. */
export type BeerCatalogItem = Pick<
  Beer,
  | 'variant'
  | 'name'
  | 'type'
  | 'tag'
  | 'abv'
  | 'description'
  | 'image'
  | 'untappdRating'
  | 'topBeerDrops'
  | 'recipe'
  | 'availability'
>

export function toBeerCatalogItem(beer: Beer): BeerCatalogItem {
  const availability: BeerAvailability = {}
  for (const [location, value] of Object.entries(beer.availability)) {
    if (typeof value === 'object' && value !== null) {
      availability[location] = { tap: value.tap, cansAvailable: value.cansAvailable }
    }
  }

  return {
    variant: beer.variant,
    name: beer.name,
    type: beer.type,
    tag: beer.tag,
    abv: beer.abv,
    description: beer.description,
    image: beer.image,
    untappdRating: beer.untappdRating,
    topBeerDrops: beer.topBeerDrops,
    recipe: beer.recipe,
    availability,
  }
}

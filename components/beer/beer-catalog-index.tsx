import Link from 'next/link'
import type { Beer } from '@/lib/types/beer'
import { getBeerSlug } from '@/lib/utils/formatters'

interface BeerCatalogIndexProps {
  beers: Pick<Beer, 'variant' | 'name'>[]
}

/** All beer pages stay crawlable, independently of the interactive grid. */
export function BeerCatalogIndex({ beers }: BeerCatalogIndexProps) {
  // Pin collation instead of depending on the server's default locale.
  const beersByName = beers.slice().sort((a, b) => a.name.localeCompare(b.name, 'en'))

  return (
    <details className="mt-12 text-center">
      <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
        All beers ({beers.length})
      </summary>
      <ul className="mt-4 columns-2 sm:columns-3 lg:columns-4 gap-6 text-left text-sm">
        {beersByName.map((beer) => (
          <li key={beer.variant}>
            <Link
              href={`/beer/${getBeerSlug(beer)}`}
              prefetch={false}
              className="inline-block py-1 text-muted-foreground hover:text-foreground hover:underline"
            >
              {beer.name}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

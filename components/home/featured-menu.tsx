'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ScrollReveal } from '@/components/ui/scroll-reveal'
import { Pencil } from '@/components/icons'
import { beerHref } from '@/lib/config/beer-filters'
import { useLocationContext } from '@/components/location/location-provider'
import { DraftBeerCard } from '@/components/beer/draft-beer-card'
import { useAuth } from '@/lib/hooks/use-auth'
import { SectionHeader } from '@/components/ui/section-header'
import {
  CanCard,
  EmptyMenu,
  convertMenuItems,
  useMenuHour,
  type MenuItem,
  type MenuType,
} from '@/components/menu/menu-items'
import type { Menu } from '@/src/payload-types'
import type { Beer } from '@/lib/types/beer'

interface FeaturedMenuProps {
  menus: Menu[]
  menuType: MenuType
}

/** Filter items by location (returns all if 'all' or unspecified) */
function filterByLocation(items: MenuItem[], currentLocation: string): MenuItem[] {
  if (!currentLocation || currentLocation === 'all') return items
  return items.filter((item) => item.locationSlug === currentLocation)
}

/** Admin edit buttons for each menu location */
function AdminEditButtons({
  menusArray,
  currentLocation,
}: {
  menusArray: Menu[]
  currentLocation: string
}) {
  const { isAuthenticated } = useAuth()
  if (!isAuthenticated) return null

  return (
    <div className="flex gap-2">
      {menusArray.map((menuData) => {
        if (!menuData?.id) return null
        const location = typeof menuData.location === 'object' ? menuData.location : null
        const locationSlug = location?.slug
        const locationName = location?.name
        if (!locationSlug) return null
        if (currentLocation !== 'all' && currentLocation !== locationSlug) return null

        return (
          <Button key={menuData.id} asChild variant="outline" size="sm">
            <a
              href={`/admin/collections/menus/${menuData.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Pencil className="h-4 w-4 mr-1" />
              {currentLocation === 'all' ? `Edit ${locationName}` : 'Edit'}
            </a>
          </Button>
        )
      })}
    </div>
  )
}

/** Can card component for cans display */

function FeaturedMenu({ menus, menuType }: FeaturedMenuProps) {
  const title = menuType === 'draft' ? 'Draft' : 'Cans'
  const now = useMenuHour()
  const { currentLocation, currentLocationData } = useLocationContext()
  const locationName = currentLocationData?.name
  const allItems = useMemo(() => menus.flatMap((menu) => convertMenuItems(menu)), [menus])
  const displayItems = useMemo(
    () => filterByLocation(allItems, currentLocation),
    [currentLocation, allItems],
  )

  // Homepage section mode. The id is the scroll target for the On Tap Now card;
  // the sticky-header offset comes from html { scroll-padding-top } in globals.
  return (
    <section id={menuType} className="py-16 lg:py-24 bg-background">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <SectionHeader
            title={title}
            locationName={locationName}
            actions={<AdminEditButtons menusArray={menus} currentLocation={currentLocation} />}
          />
        </ScrollReveal>

        <div className="mb-8">
          {displayItems.length > 0 ? (
            menuType === 'draft' ? (
              <ul
                className="max-w-2xl mx-auto list-none p-0 m-0 space-y-1"
                suppressHydrationWarning
              >
                {displayItems.map((item, index) => (
                  <li key={`${item.variant}-${index}`}>
                    <DraftBeerCard beer={item as unknown as Beer} />
                  </li>
                ))}
              </ul>
            ) : (
              <div
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
                suppressHydrationWarning
              >
                {displayItems.map((item, index) => (
                  <CanCard key={`${item.variant}-${index}`} item={item} now={now} />
                ))}
              </div>
            )
          ) : (
            <EmptyMenu menuType={menuType} />
          )}
        </div>

        <div className="text-center">
          <Button asChild variant="outline" size="lg">
            <Link href={beerHref(menuType === 'draft' ? 'tap' : 'cans')} prefetch={false}>
              {menuType === 'draft' ? 'View All Beer' : 'View All Cans'}
            </Link>
          </Button>
        </div>
      </div>
    </section>
  )
}

/** Convenience wrapper for draft beer menu */
export function FeaturedBeers(props: Omit<FeaturedMenuProps, 'menuType'>): React.ReactElement {
  return <FeaturedMenu {...props} menuType="draft" />
}

/** Convenience wrapper for cans menu */
export function FeaturedCans(props: Omit<FeaturedMenuProps, 'menuType'>): React.ReactElement {
  return <FeaturedMenu {...props} menuType="cans" />
}

'use client'

import { useLayoutEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import styles from '@/components/motion/navigation-indicator.module.css'

/** A site navigation entry. */
interface NavItem {
  label: string
  href: string
  /** False keeps a heavy page out of viewport prefetch, which runs on every page. */
  prefetch?: false
}

const navigationItems: NavItem[] = [
  // Carries every distributor: about 50 KB compressed per prefetch.
  { label: 'Find Our Beer', href: '/beer-map', prefetch: false },
  { label: 'Beer', href: '/beer' },
  { label: 'Food', href: '/food' },
  { label: 'Events', href: '/events' },
  { label: 'About', href: '/about' },
  { label: 'FAQ', href: '/faq' },
]

/** True on the item's page and on pages nested under it (`/beer/aardwolf` → Beer). */
export function isNavItemActive(pathname: string | null, href: string): boolean {
  return pathname === href || !!pathname?.startsWith(`${href}/`)
}

/**
 * Desktop header navigation. The mobile menu renders its own list from
 * `navigationItems` (see mobile-menu.tsx).
 */
export function Navigation() {
  const pathname = usePathname()
  const navRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const nav = navRef.current!
    const activeLink = nav.querySelector<HTMLElement>('[aria-current="page"]')
    if (!activeLink) {
      delete nav.dataset.indicatorReady
      return
    }

    // Measure only on route/size changes, never on animation frames or scroll.
    // Local offsets stay stable while the sticky header changes height.
    const updateIndicator = (): void => {
      if (!activeLink.offsetWidth) return
      nav.style.setProperty('--nav-indicator-x', `${activeLink.offsetLeft}px`)
      nav.style.setProperty('--nav-indicator-width', `${activeLink.offsetWidth}px`)
      nav.dataset.indicatorReady = 'true'
    }

    updateIndicator()
    const observer = new ResizeObserver(updateIndicator)
    observer.observe(nav)
    observer.observe(activeLink)
    return () => observer.disconnect()
  }, [pathname])

  return (
    <nav
      ref={navRef}
      className={cn('relative flex items-center gap-2 lg:gap-4 xl:gap-6', styles.navigation)}
      aria-label="Main navigation"
    >
      {navigationItems.map((item) => {
        const isActive = isNavItemActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={item.prefetch}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              // py-1, not pb-1: the bottom gap clears the active underline, and the
              // matching top padding keeps the label on the header's centerline.
              'relative py-1 transition-all duration-200 ease-in-out whitespace-nowrap text-sm font-semibold',
              isActive ? 'text-foreground' : 'text-foreground hover:text-muted-foreground',
            )}
          >
            {item.label}
            {isActive && (
              <span
                aria-hidden
                className={cn('absolute bottom-0 left-0 right-0 h-0.5 bg-primary', styles.fallback)}
              />
            )}
          </Link>
        )
      })}
      <span aria-hidden className={cn('h-0.5 bg-primary', styles.indicator)} />
    </nav>
  )
}

/**
 * Footer-only links. Private Events, Donations, and Jobs stay out of the header and mobile menu.
 */
const footerOnlyItems: NavItem[] = [
  { label: 'Private Events', href: '/private-events' },
  { label: 'Donations', href: '/donate' },
  { label: 'Jobs', href: '/jobs' },
]

export { navigationItems, footerOnlyItems }

'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from '@/components/ui/empty'
import { Beer as BeerIcon, Package } from '@/components/icons'
import { GlassIcon } from '@/lib/utils/beer-icons'
import { BeerLinkWrapper } from '@/components/beer/beer-link-wrapper'
import { useClockBucket } from '@/lib/hooks/use-clock-bucket'
import { getMediaUrl, canSpriteAnimation } from '@/lib/utils/media-utils'
import { extractBeerFromMenuItem, extractProductFromMenuItem } from '@/lib/utils/menu-item-utils'
import type { Menu, Style } from '@/src/payload-types'
import { getBeerBadgeLabel } from '@/lib/types/beer'
import { TopBeerDropsLink } from '@/components/beer/top-beer-drops-link'
import { UntappdRating } from '@/components/beer/untappd-rating'
import type { OtherMenuCategory } from '@/lib/config/other-menu'
import { formatPriceText, parsePrice } from '@/lib/utils/formatters'

const HOUR_MS = 60 * 60 * 1000

export function useMenuHour() {
  const hour = useClockBucket(HOUR_MS)
  return hour === null ? null : hour * HOUR_MS
}

export type MenuType = 'draft' | 'cans'

export interface MenuItem {
  variant: string
  name: string
  type: string
  /** Product choices shown as quiet text on Other Things boards. */
  options?: string[]
  /** Optional grouping for Other Things products. */
  otherCategory?: OtherMenuCategory
  abv?: string
  description: string
  glutenFree: boolean
  /** Image URL from Payload CMS Media, or undefined if no image */
  imageUrl?: string
  /** Can-rotation sprite sheet URL (beer.labelVideo — a PNG, not a video).
   *  Only populated when the menu enables labelVideos; CanCard animates it
   *  via CSS (see canSpriteAnimation) whenever present. */
  labelVideoUrl?: string
  onDraft?: boolean
  glass?: string
  fourPack?: string
  bottlePrice?: string
  /** Beer from another brewery */
  guestTap?: boolean
  /** Collaboration brew */
  collab?: boolean
  /** Other brewery named in the collaboration badge */
  collabBrewery?: string
  recipe?: number
  hops?: string
  tap?: number
  pricing: {
    draftPrice?: number
    /** The draft price as entered, when it's free text; see BeerPricing. */
    draftPriceText?: string
    halfPour?: number
    halfPourOnly?: boolean
  }
  availability: {
    hideFromSite?: boolean
  }
  slug?: string
  style?: string | Style
  locationSlug?: string
  /** Beer creation date: drives the automatic "Just Released" badge */
  createdAt?: string
  /** Untappd rating (0-5 scale) */
  untappdRating?: number | null
  /** Promotion shown only on fullscreen can menus. */
  promotion?: string
  /** Top Beer Drops URL */
  topBeerDrops?: string
  /** True when this slot has no product assigned (empty tap) */
  isEmpty?: boolean
  [key: string]: unknown
}

export function EmptyMenu({ menuType }: { menuType: MenuType }) {
  const emptyMessage =
    menuType === 'draft'
      ? 'No beers on draft right now. Check back soon!'
      : 'No cans available. Check back soon for cans to take home.'

  return (
    <Empty className="border border-dashed border-border/60 rounded-xl p-8">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {menuType === 'draft' ? (
            <BeerIcon className="h-6 w-6" />
          ) : (
            <Package className="h-6 w-6" />
          )}
        </EmptyMedia>
        <EmptyTitle className="text-xl">
          No {menuType === 'draft' ? 'beers' : 'cans'} available
        </EmptyTitle>
        <EmptyDescription className="text-muted-foreground">{emptyMessage}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

/** URL of a beer's can-rotation sprite sheet, or undefined. PNG and WebP
 *  sheets qualify (sheets upload as WebP, but Payload's formatOptions may
 *  re-encode to .png server-side): pre-sprite records still hold a .webm in
 *  labelVideo, which can't be a CSS background image, so those fall through
 *  to the still image until the label is regenerated in the admin. */
function spriteSheetUrl(labelVideo: unknown): string | undefined {
  const url = getMediaUrl(labelVideo)
  return url && /\.(png|webp)($|\?)/i.test(url) ? url : undefined
}

/** Convert Payload menu items to display-ready MenuItem format */
export function convertMenuItems(menuData: Menu, labelVideos = false): MenuItem[] {
  if (!menuData?.items) return []

  const location = typeof menuData.location === 'object' ? menuData.location : null
  const locationSlug = location?.slug

  return menuData.items
    .map((item, index) => {
      // Try to extract beer first
      const beer = extractBeerFromMenuItem(item)

      // If not a beer, check if it's a product
      if (!beer) {
        const prod = extractProductFromMenuItem(item)
        if (prod) {
          const productOptions = prod.options ?? []

          return {
            variant: String(prod.id || `product-${index}`),
            name: String(prod.name || 'Unknown Product'),
            type: productOptions.join(', '),
            options: productOptions,
            otherCategory: prod.category || undefined,
            abv: prod.abv ? String(prod.abv) : '',
            description: String(prod.description || ''),
            glutenFree: false,
            imageUrl: undefined,
            glass: 'pint',
            fourPack: String(prod.price || item.price || ''),
            recipe: 0,
            hops: undefined,
            tap: index + 1,
            pricing: {
              draftPrice: parsePrice(item.price) ?? parsePrice(prod.price),
              draftPriceText: item.price || prod.price || undefined,
            },
            availability: {
              hideFromSite: false,
            },
            slug: String(prod.id || `product-${index}`),
            style: undefined,
            locationSlug: locationSlug ? String(locationSlug) : undefined,
            guestTap: prod.guestTap || false,
            collab: prod.collab || false,
            createdAt: prod.createdAt,
            promotion: item.promotion || undefined,
            isProduct: true,
          }
        }
        // Empty slot — no product assigned (represents an empty tap)
        return {
          variant: `empty-${index}`,
          name: '',
          type: '',
          abv: '',
          description: '',
          glutenFree: false,
          glass: 'pint',
          tap: index + 1,
          pricing: {},
          availability: { hideFromSite: false },
          isEmpty: true,
        }
      }

      if (!beer.slug) return null

      const style = typeof beer.style === 'object' ? beer.style : null
      const styleName = style?.name || (typeof beer.style === 'string' ? beer.style : '')

      return {
        variant: String(beer.slug),
        name: String(beer.name || ''),
        type: String(styleName || ''),
        abv: beer.abv ? String(beer.abv) : '',
        description: String(beer.description || ''),
        glutenFree: false,
        imageUrl: getMediaUrl(beer.image, 'card'),
        // Gated here (not per render site) so public pages never even carry
        // the sprite-sheet URL; CanCard animates it iff present.
        labelVideoUrl: labelVideos ? spriteSheetUrl(beer.labelVideo) : undefined,
        glass: String(beer.glass || 'pint'),
        fourPack: item.price?.trim() || (beer.fourPack ? String(beer.fourPack) : undefined),
        bottlePrice: beer.bottlePrice ? String(beer.bottlePrice) : undefined,
        recipe: beer.recipe || 0,
        hops: beer.hops ? String(beer.hops) : undefined,
        tap: index + 1, // 1-based tap/draft number from position in menu
        pricing: {
          draftPrice: parsePrice(item.price) ?? beer.draftPrice,
          draftPriceText: item.price || undefined,
          halfPour: beer.halfPour ?? undefined,
          halfPourOnly: beer.halfPourOnly || false,
        },
        availability: {
          hideFromSite: beer.hideFromSite || false,
        },
        slug: String(beer.slug),
        style: styleName, // Pass as string, not object
        locationSlug: locationSlug ? String(locationSlug) : undefined,
        // Stored for badge logic (collab overrides "just released")
        collab: beer.collab || false,
        collabBrewery: beer.collabBrewery || undefined,
        createdAt: beer.createdAt,
        untappdRating: beer.untappdRating ?? null,
        topBeerDrops: beer.topBeerDrops || undefined,
        promotion: item.promotion || undefined,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null && !item.isEmpty)
}

export function CanCard({
  item,
  now,
  fullscreen = false,
  accentColor,
}: {
  item: MenuItem
  /** Clock for the "Just Released" badge; see getBeerBadgeLabel. */
  now: number | null
  fullscreen?: boolean
  accentColor?: string
}) {
  const badgeLabel = getBeerBadgeLabel(item, now)
  const [imageError, setImageError] = useState(false)

  // Fallback content when no image or image failed to load
  const renderFallback = (heightClass?: string) => (
    <div
      className={`flex items-center justify-center ${heightClass || 'h-full'}`}
      role="img"
      aria-label={`${item.name} - ${item.type || 'Craft beer'}`}
    >
      <div className="text-center px-4">
        <div className="text-2xl font-bold text-muted-foreground mb-2">{item.name}</div>
        <div className="text-sm text-muted-foreground">{item.type}</div>
      </div>
    </div>
  )

  // Shared image rendering logic
  const renderImage = (heightClass?: string) => {
    // Baked can rotation available: animate the sprite sheet with CSS. It's an
    // alpha PNG driven by a steps() sweep — NOT a <video> — because the menu
    // TVs (Samsung Frame, Tizen browser) decode only one video at a time and
    // don't composite WebM alpha, so a grid of <video> cans showed one can plus
    // black rectangles. See canSpriteAnimation / CAN_SPRITE. The flex wrapper
    // centers the portrait frame the way object-contain did for the video.
    if (item.labelVideoUrl) {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="h-full w-auto max-w-full"
            style={canSpriteAnimation(item.labelVideoUrl)}
            role="img"
            aria-label={`${item.name} - ${item.type || 'Craft beer'} rotating can`}
          />
        </div>
      )
    }
    if (item.imageUrl && !imageError) {
      return (
        <Image
          src={item.imageUrl}
          alt={`${item.name} - ${item.type || 'Craft beer'} can`}
          fill
          className="object-contain"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
          onError={() => setImageError(true)}
        />
      )
    }
    return renderFallback(heightClass)
  }

  const href = `/beer/${item.variant.toLowerCase()}`
  const hidden = item.availability.hideFromSite

  if (fullscreen) {
    return (
      <BeerLinkWrapper
        href={href}
        label={item.name}
        hidden={hidden}
        className="can-tile group cursor-pointer flex flex-col h-full min-h-0"
      >
        {/* flex-1 min-h-0, not a fixed 28vh: the can takes whatever height is
            left after the text block, so a name that wraps to two lines shrinks
            the can instead of pushing the tile past the bottom of the screen. */}
        <div className="relative w-full flex-1 min-h-0 bg-transparent transition-transform duration-200 group-hover:scale-[1.02]">
          {renderImage()}
          {badgeLabel && (
            <Badge
              variant="default"
              className="absolute left-1/2 -translate-x-1/2"
              style={{ bottom: '-0.8vh', fontSize: '1.3vh' }}
            >
              {badgeLabel}
            </Badge>
          )}
        </div>
        <div
          className="flex flex-col items-center text-center flex-shrink-0"
          style={{ gap: '0.5vh', marginTop: '1.5vh' }}
        >
          {/* Deliberately no reserved second line: reserving one kept can images
              aligned when a name wrapped, but left a visible gap under every
              single-line name — which is the common case at 16:9, where nothing
              wraps. A name that does wrap now just sits its own can slightly
              lower rather than taxing all thirteen others. */}
          <h3
            className="can-tile-name font-bold leading-tight transition-colors duration-[250ms]"
            style={{ color: accentColor }}
          >
            {item.name}
          </h3>
          {/* Rating sits with the price, not the style badge: long style names
              ("Hazy India Pale Ale") plus the rating overflow narrow tiles. */}
          <div className="flex items-center" style={{ gap: '0.8vh' }}>
            <Badge variant="outline" style={{ fontSize: '1.6vh' }}>
              {item.type}
            </Badge>
            {item.topBeerDrops && (
              <TopBeerDropsLink
                url={item.topBeerDrops}
                beerName={item.name}
                className="text-foreground hover:text-primary transition-colors drop-shadow-md"
                style={{ height: '2.2vh', width: '2.2vh' }}
              />
            )}
          </div>
          {/* Guards test the displayed text, so a 0 or blank price hides its line. */}
          {(!item.isProduct ||
            formatPriceText(item.fourPack) ||
            formatPriceText(item.bottlePrice)) && (
            <div className="flex items-center" style={{ gap: '0.8vh' }}>
              {!item.isProduct && (
                <UntappdRating
                  rating={item.untappdRating}
                  className="can-tile-price"
                  style={{ gap: '0.3vh' }}
                  iconStyle={{ height: '1em', width: '1em' }}
                />
              )}
              {formatPriceText(item.fourPack) && (
                <span
                  className="can-tile-price font-semibold transition-colors duration-[250ms]"
                  style={{ color: accentColor }}
                >
                  {formatPriceText(item.fourPack)}{' '}
                  <span className="can-tile-price-sub font-semibold text-foreground-muted">
                    • Four Pack
                  </span>
                </span>
              )}
              {formatPriceText(item.bottlePrice) && (
                <span
                  className="can-tile-price font-semibold transition-colors duration-[250ms]"
                  style={{ color: accentColor }}
                >
                  {formatPriceText(item.bottlePrice)}{' '}
                  <span className="can-tile-price-sub font-semibold text-foreground-muted">
                    • Bottle
                  </span>
                </span>
              )}
            </div>
          )}
          {item.promotion && (
            <Badge
              variant="destructive"
              className="max-w-full whitespace-normal px-3 py-1 text-center uppercase leading-tight shadow-md shadow-destructive/30"
              style={{ fontSize: '1.4vh' }}
            >
              {item.promotion}
            </Badge>
          )}
          {item.onDraft && (
            <Badge
              variant="default"
              className="flex items-center"
              style={{ fontSize: '1.3vh', gap: '0.3vh' }}
            >
              <div style={{ height: '1.5vh', width: '1.5vh' }}>
                <GlassIcon glass={item.glass} className="w-full h-full" />
              </div>
              Pouring
            </Badge>
          )}
        </div>
      </BeerLinkWrapper>
    )
  }

  return (
    <BeerLinkWrapper
      href={href}
      label={item.name}
      hidden={hidden}
      className="group flex flex-col cursor-pointer transition-transform duration-200 hover:-translate-y-1"
    >
      <div className="relative h-64 w-full flex-shrink-0 mb-4 bg-transparent transition-transform duration-200 group-hover:scale-[1.02]">
        {renderImage()}
        {badgeLabel && (
          <Badge variant="default" className="absolute -bottom-3 left-1/2 -translate-x-1/2 text-xs">
            {badgeLabel}
          </Badge>
        )}
      </div>
      <div>
        <h3 className="text-xl font-semibold text-center mb-2">{item.name}</h3>
        {/* ABV joins the rating here. The same beer can appear in the draft
            section and in this one, and the draft row gave you ABV while the
            can card gave only a rating — the two sections disagreed about what
            a beer is. */}
        <div className="flex items-center justify-center gap-2 mb-2">
          {item.abv && <span className="text-sm font-semibold tabular-nums">{item.abv}%</span>}
          {item.abv && !item.isProduct && (item.untappdRating ?? 0) > 0 && (
            <span className="text-muted-foreground" aria-hidden>
              &middot;
            </span>
          )}
          {!item.isProduct && <UntappdRating rating={item.untappdRating} />}
        </div>
        <div className="flex items-center justify-center gap-2">
          <Badge variant="outline" className="text-xs">
            {item.type}
          </Badge>
          {item.topBeerDrops && (
            <TopBeerDropsLink
              url={item.topBeerDrops}
              beerName={item.name}
              className="h-6 w-6 text-foreground hover:text-primary transition-colors"
            />
          )}
        </div>
      </div>
      {/* No "View Details" button. The whole card is already the link, so the
          button was a second target for the same destination — and eight
          identical copies of the same two words were the loudest thing in the
          grid. */}
    </BeerLinkWrapper>
  )
}

/**
 * LocalBusiness schema generation for brewery locations
 * Helps with local SEO, Google Maps, and "near me" searches
 * @see https://schema.org/LocalBusiness
 * @see https://developers.google.com/search/docs/appearance/structured-data/local-business
 */

import type { PayloadLocation } from '@/lib/types/location'
import { WEEKDAYS } from '@/lib/types/location'
import { extractDayHours, formatHourMinute } from '@/lib/config/locations'
import { geoFromCoordinates, postalAddressFromLocation } from './json-ld'
import { getMediaUrl } from './media-utils'
import {
  ORGANIZATION_ID,
  WEBSITE_ID,
  organizationSchema,
  breweryId,
  LOLEV_BASE_URL,
  LOLEV_OG_IMAGE_URL,
  SOCIAL_PROFILE_URLS,
} from './schema-shared'

/** Minimal week-hours row from getWeeklyHoursWithHolidays (avoids importing payload-api). */
export interface SchemaHoursDay {
  day: string
  open: string | null
  close: string | null
  closed: boolean
  timezone?: string
  holidayName?: string
  date?: Date | string
}

function groupOpeningHours(
  rows: { day: string; opens: string; closes: string }[],
) {
  const hoursMap = new Map<string, string[]>()
  for (const row of rows) {
    const key = `${row.opens}-${row.closes}`
    const days = hoursMap.get(key)
    if (days) {
      days.push(row.day)
    } else {
      hoursMap.set(key, [row.day])
    }
  }
  return Array.from(hoursMap.entries()).map(([timeRange, days]) => {
    const [opens, closes] = timeRange.split('-')
    return {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: days,
      opens,
      closes,
    }
  })
}

/**
 * Regular weekly hours from the location document — not this week's holiday
 * overrides, which Google expects on specialOpeningHoursSpecification.
 */
function generateOpeningHours(location: PayloadLocation) {
  const rows: { day: string; opens: string; closes: string }[] = []
  for (const day of WEEKDAYS) {
    const hours = extractDayHours(location, day)
    if (!hours || hours.closed) continue
    rows.push({
      day: day.charAt(0).toUpperCase() + day.slice(1),
      opens: hours.open,
      closes: hours.close,
    })
  }
  return groupOpeningHours(rows)
}

function toDateKey(value: Date | string): string {
  if (typeof value === 'string') return value.split('T')[0]
  return value.toISOString().split('T')[0]
}

function generateSpecialHours(
  location: PayloadLocation,
  weeklyHours?: SchemaHoursDay[],
) {
  if (!weeklyHours?.length) return []
  const timezone = location.timezone || 'America/New_York'
  const specs = []
  for (const day of weeklyHours) {
    if (!day.holidayName || !day.date) continue
    const valid = toDateKey(day.date)
    let opens: string | undefined
    let closes: string | undefined
    if (day.closed) {
      opens = '00:00'
      closes = '00:00'
    } else if (day.open && day.close) {
      const tz = day.timezone || timezone
      opens = formatHourMinute(day.open, tz)
      closes = formatHourMinute(day.close, tz)
    }
    specs.push({
      '@type': 'OpeningHoursSpecification',
      validFrom: valid,
      validThrough: valid,
      opens,
      closes,
    })
  }
  return specs
}

function locationKey(location: PayloadLocation): string {
  return location.slug || location.id
}

function locationMatchKey(location: PayloadLocation): string {
  return `${location.slug || ''} ${location.name || ''} ${location.address?.city || ''}`.toLowerCase()
}

/**
 * Local service areas for Brewery JSON-LD. Zelienople covers Butler County and
 * nearby towns; Lawrenceville covers Allegheny County / Pittsburgh.
 */
function areaServedForLocation(location: PayloadLocation) {
  const key = locationMatchKey(location)
  if (key.includes('zelienople')) {
    return [
      { '@type': 'AdministrativeArea', name: 'Butler County' },
      { '@type': 'City', name: 'Zelienople' },
      { '@type': 'Place', name: 'Cranberry Township' },
      { '@type': 'City', name: 'Harmony' },
      { '@type': 'City', name: 'Mars' },
    ]
  }
  if (key.includes('lawrenceville')) {
    return [
      { '@type': 'AdministrativeArea', name: 'Allegheny County' },
      { '@type': 'City', name: 'Pittsburgh' },
      { '@type': 'Place', name: 'Lawrenceville' },
    ]
  }
  return undefined
}

function breweryDescription(location: PayloadLocation): string {
  const key = locationMatchKey(location)
  if (key.includes('zelienople')) {
    return (
      'Lolev Beer taproom in Zelienople, Butler County. Craft brewery serving purposeful beer ' +
      'and building community, with modern ales, expressive lagers, and oak-aged beer.'
    )
  }
  if (key.includes('lawrenceville')) {
    return (
      'Lolev Beer taproom in Pittsburgh Lawrenceville. Craft brewery serving purposeful beer ' +
      'and building community, with modern ales, expressive lagers, and oak-aged beer.'
    )
  }
  return (
    'Craft brewery serving purposeful beer and building community in the Pittsburgh area. ' +
    'Offering modern ales, expressive lagers, and oak-aged beer.'
  )
}

export function generateLocalBusinessSchema(
  location: PayloadLocation,
  weeklyHours?: SchemaHoursDay[],
) {
  const slug = locationKey(location)
  const pageUrl = `${LOLEV_BASE_URL}/${slug}`

  const images: string[] = [LOLEV_OG_IMAGE_URL]
  const heroImage = getMediaUrl(location.images?.hero)
  const cardImage = getMediaUrl(location.images?.card)
  if (heroImage) images.push(heroImage)
  if (cardImage) images.push(cardImage)

  const areaServed = areaServedForLocation(location)
  const geo = geoFromCoordinates(location.coordinates)
  const specialHours = generateSpecialHours(location, weeklyHours)

  return {
    '@context': 'https://schema.org',
    '@type': 'Brewery',
    '@id': breweryId(slug),
    parentOrganization: { '@id': ORGANIZATION_ID },
    name: `Lolev Beer - ${location.name}`,
    description: breweryDescription(location),
    image: images,
    logo: LOLEV_OG_IMAGE_URL,
    url: pageUrl,
    hasMenu: pageUrl,
    address: postalAddressFromLocation(location),
    openingHoursSpecification: generateOpeningHours(location),
    priceRange: '$$',
    servesCuisine: ['American', 'Beer'],
    acceptsReservations: false,
    currenciesAccepted: 'USD',
    paymentAccepted: 'Cash, Credit Card, Debit Card',
    sameAs: SOCIAL_PROFILE_URLS,
    ...(areaServed && { areaServed }),
    ...(geo && {
      geo,
      hasMap: `https://www.google.com/maps/search/?api=1&query=${geo.latitude},${geo.longitude}`,
    }),
    ...(specialHours.length > 0 && { specialOpeningHoursSpecification: specialHours }),
    ...(location.basicInfo?.phone && { telephone: location.basicInfo.phone }),
    ...(location.basicInfo?.email && { email: location.basicInfo.email }),
  }
}

/**
 * Generate LocalBusiness schemas for all locations
 */
export function generateLocalBusinessSchemas(
  locations: PayloadLocation[],
  weeklyHoursBySlug?: Record<string, SchemaHoursDay[]>,
) {
  return locations
    .filter((loc) => loc.active !== false)
    .map((loc) => generateLocalBusinessSchema(loc, weeklyHoursBySlug?.[locationKey(loc)]))
}

/** Organization metadata plus references to the active taprooms. */
export function generateOrganizationSchema(locations: PayloadLocation[] = []) {
  const active = locations.filter((location) => location.active !== false)
  const firstLocation = active[0]
  return {
    '@context': 'https://schema.org',
    ...organizationSchema,
    ...(firstLocation && {
      telephone: firstLocation.basicInfo?.phone || undefined,
      address: postalAddressFromLocation(firstLocation),
      location: active.map((location) => ({ '@id': breweryId(locationKey(location)) })),
    }),
  }
}

function crawlablePostalAddress(location: PayloadLocation) {
  const street = location.address?.street?.trim()
  const city = location.address?.city?.trim()
  const state = location.address?.state?.trim()
  const zip = location.address?.zip?.trim()
  if (!street && !city && !state && !zip) return undefined
  return {
    '@type': 'PostalAddress',
    ...(street ? { streetAddress: street } : {}),
    ...(city ? { addressLocality: city } : {}),
    ...(state ? { addressRegion: state } : {}),
    ...(zip ? { postalCode: zip } : {}),
    addressCountry: 'US',
  }
}

/**
 * One Organization plus one Brewery per active taproom, for the layout JSON-LD
 * script. Hours, phone, address, and coordinates come from the location
 * document. A phone, address line, coordinate, or hours row is included only
 * when that location record has it.
 */
export function generateCrawlableSiteGraph(locations: PayloadLocation[]) {
  const organization = generateOrganizationSchema(locations)
  const breweries = locations
    .filter((location) => location.active !== false)
    .map((location) => {
      const schema = generateLocalBusinessSchema(location)
      const address = crawlablePostalAddress(location)
      const phone = location.basicInfo?.phone?.trim()
      return {
        ...schema,
        telephone: phone || undefined,
        address,
        openingHoursSpecification:
          schema.openingHoursSpecification.length > 0 ? schema.openingHoursSpecification : undefined,
      }
    })

  return {
    '@context': 'https://schema.org',
    '@graph': [organization, ...breweries] as [typeof organization, ...typeof breweries],
  }
}

/**
 * Generate WebSite schema for site identity
 * Links the website to the organization
 */
export function generateWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'Lolev Beer',
    url: LOLEV_BASE_URL,
    description:
      'Craft brewery in Pittsburgh serving modern ales, expressive lagers, and oak-aged beer.',
    publisher: {
      '@id': ORGANIZATION_ID,
    },
  }
}

/**
 * JSON-LD structured data utilities for SEO
 * Generates schema.org compliant structured data for events and other content
 * @see https://developers.google.com/search/docs/appearance/structured-data/event
 */

import { BreweryEvent, EventStatus } from '@/lib/types/event'
import { FoodVendorSchedule } from '@/lib/types/food'
import type { LocationSlug, PayloadLocation } from '@/lib/types/location'
import type { Event as PayloadCmsEvent } from '@/src/payload-types'
import { formatTime } from './formatters'
import { fromZonedTime } from 'date-fns-tz'
import { getMediaUrl } from './media-utils'
import { safeHttpUrl } from './url-utils'
import {
  LOLEV_BASE_URL,
  LOLEV_OG_IMAGE_URL,
  organizationSchema,
  normalizeLngLat,
} from './schema-shared'

/** NAP address shared by Event Place, LocalBusiness, and Organization. */
export function postalAddressFromLocation(
  location: Pick<PayloadLocation, 'address'>,
) {
  return {
    '@type': 'PostalAddress',
    streetAddress: location.address?.street || '',
    addressLocality: location.address?.city || '',
    addressRegion: location.address?.state || 'PA',
    postalCode: location.address?.zip || '',
    addressCountry: 'US',
  }
}

export function geoFromCoordinates(coordinates: unknown) {
  const lngLat = normalizeLngLat(coordinates)
  if (!lngLat) return undefined
  const [lng, lat] = lngLat
  return {
    '@type': 'GeoCoordinates',
    latitude: lat,
    longitude: lng,
  }
}

function locationSlugFromRelation(location: unknown): LocationSlug | undefined {
  if (typeof location === 'object') {
    const rel = location as { slug?: string | null; id?: string } | null
    return (rel?.slug || rel?.id) as LocationSlug | undefined
  }
  return location as LocationSlug | undefined
}

/**
 * Get location Place data for JSON-LD from PayloadLocation
 */
function getLocationPlaceFromPayload(location: PayloadLocation) {
  const geo = geoFromCoordinates(location.coordinates)
  return {
    '@type': 'Place',
    name: `Lolev Beer - ${location.name}`,
    address: postalAddressFromLocation(location),
    ...(geo && { geo }),
    ...(location.basicInfo?.phone && { telephone: location.basicInfo.phone }),
  }
}

function getDefaultPlace() {
  return {
    '@type': 'Place',
    name: 'Lolev Beer',
    address: postalAddressFromLocation({}),
  }
}

/** Free-entry offer; `url` is the event's own ticket or info site, if any. */
function complimentaryOffer(url?: string) {
  return {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
    availability: 'https://schema.org/InStock',
    ...(url && { url }),
  }
}

/** Make media/site paths absolute for Google rich results. */
function absoluteAssetUrl(url?: string | null): string | undefined {
  if (!url) return undefined
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  if (url.startsWith('/')) return `${LOLEV_BASE_URL}${url}`
  return url
}

/** Prefer a CMS/event image; always fall back to the site OG image. */
function resolveEventImage(...candidates: Array<string | null | undefined>): string {
  for (const candidate of candidates) {
    const absolute = absoluteAssetUrl(candidate)
    if (absolute) return absolute
  }
  return LOLEV_OG_IMAGE_URL
}

function organizationPerformer(name: string, url?: string) {
  return url ? { '@type': 'Organization', name, url } : { '@type': 'Organization', name }
}

function qualifyEventName(name: string, locationName?: string): string {
  const trimmed = name.trim()
  if (!locationName || trimmed.includes(locationName)) return trimmed
  return `${trimmed} — ${locationName}`
}

/**
 * Convert event status to schema.org EventStatus
 */
function getEventStatus(status: EventStatus): string {
  const statusMap: Partial<Record<EventStatus, string>> = {
    [EventStatus.CANCELLED]: 'https://schema.org/EventCancelled',
    [EventStatus.POSTPONED]: 'https://schema.org/EventPostponed',
    [EventStatus.SCHEDULED]: 'https://schema.org/EventScheduled',
    [EventStatus.SOLD_OUT]: 'https://schema.org/EventScheduled',
    [EventStatus.COMPLETED]: 'https://schema.org/EventScheduled',
    [EventStatus.DRAFT]: 'https://schema.org/EventScheduled',
  }
  return statusMap[status] || 'https://schema.org/EventScheduled'
}

/**
 * Parse an event time string (CMS ISO or "7pm") to Pittsburgh wall-clock
 * hours and minutes. Shared with the per-event .ics builder.
 */
export function parseEventTime(timeStr: string): { hours: number; minutes: number } {
  const match = formatTime(timeStr).match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (!match) return { hours: 18, minutes: 0 }

  let hours = parseInt(match[1])
  const minutes = parseInt(match[2] || '0')
  if (hours > 23 || minutes > 59) return { hours: 18, minutes: 0 }
  const meridiem = match[3]?.toLowerCase()

  if (meridiem === 'pm' && hours !== 12) hours += 12
  else if (meridiem === 'am' && hours === 12) hours = 0
  else if (!meridiem && hours < 12) hours += 12

  return { hours, minutes }
}

/**
 * Convert date and time to ISO 8601 format
 */
function toISO8601(
  date: string,
  time?: string,
  endTime?: string,
): { startDate: string; endDate?: string } {
  const dateKey = date.split('T')[0]
  if (!time) return { startDate: dateKey }

  const { hours, minutes } = parseEventTime(time)
  const localTime = (h: number, m: number) =>
    `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
  const eventDate = fromZonedTime(`${dateKey}T${localTime(hours, minutes)}`, 'America/New_York')

  const result = { startDate: eventDate.toISOString(), endDate: undefined as string | undefined }

  if (endTime) {
    const { hours: endHours, minutes: endMinutes } = parseEventTime(endTime)
    let endDay = dateKey
    if (endHours * 60 + endMinutes < hours * 60 + minutes) {
      const next = new Date(`${dateKey}T12:00:00Z`)
      next.setUTCDate(next.getUTCDate() + 1)
      endDay = next.toISOString().split('T')[0]
    }
    const endEventDate = fromZonedTime(
      `${endDay}T${localTime(endHours, endMinutes)}`,
      'America/New_York',
    )
    result.endDate = endEventDate.toISOString()
  }

  return result
}

/**
 * Location lookup map for JSON-LD generation
 */
type LocationLookup = Map<LocationSlug, PayloadLocation>

/**
 * Canonical page for one event: `/events/<id>`, where id is a one-off event
 * id or an expanded `recurring-<definition>-<date>` occurrence. With no id,
 * the /events listing.
 */
export function eventPageUrl(eventId?: string | number): string {
  if (eventId == null || eventId === '') return `${LOLEV_BASE_URL}/events`
  return `${LOLEV_BASE_URL}/events/${encodeURIComponent(String(eventId))}`
}

/**
 * Create base event JSON-LD structure with common fields. The url is the
 * event's own /events/<id> page (food callers override it).
 */
function createBaseEventJsonLd(
  name: string,
  locationSlug: LocationSlug | undefined,
  locationLookup: LocationLookup,
  startDate = new Date().toISOString(),
  eventId?: string | number,
) {
  const location = locationSlug ? locationLookup.get(locationSlug) : undefined
  const place = location ? getLocationPlaceFromPayload(location) : getDefaultPlace()

  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: qualifyEventName(name, location?.name),
    startDate,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: place,
    organizer: organizationSchema,
    url: eventPageUrl(eventId),
    image: LOLEV_OG_IMAGE_URL,
  }
}

/**
 * Generate JSON-LD for a BreweryEvent or Payload Event
 * @param event - The event data
 * @param locationLookup - Map of location slugs to PayloadLocation objects
 */
export function generateEventJsonLd(
  event: BreweryEvent | PayloadCmsEvent,
  locationLookup: LocationLookup = new Map(),
) {
  // Check if it's a Payload event (has organizer field instead of title)
  const isPayloadEvent = 'organizer' in event && !('title' in event)

  if (isPayloadEvent) {
    const payloadEvent = event as PayloadCmsEvent
    const locationSlug = locationSlugFromRelation(payloadEvent.location)
    const { startDate, endDate } = toISO8601(
      payloadEvent.date,
      payloadEvent.startTime ?? undefined,
      payloadEvent.endTime ?? undefined,
    )

    const jsonLd = createBaseEventJsonLd(
      payloadEvent.organizer,
      locationSlug,
      locationLookup,
      startDate,
      payloadEvent.id,
    )

    // The CMS description is internal (staff-only read): describe by the
    // public summary, else the title.
    return {
      ...jsonLd,
      ...(endDate && { endDate }),
      description: payloadEvent.summary?.trim() || payloadEvent.organizer.trim(),
      image: resolveEventImage(getMediaUrl(payloadEvent.image)),
      offers: complimentaryOffer(safeHttpUrl(payloadEvent.site)),
    }
  }

  // BreweryEvent handling
  const breweryEvent = event as BreweryEvent
  const { startDate, endDate } = toISO8601(
    breweryEvent.date,
    breweryEvent.time,
    breweryEvent.endTime,
  )
  const jsonLd = createBaseEventJsonLd(
    breweryEvent.title,
    breweryEvent.location,
    locationLookup,
    startDate,
    breweryEvent.id,
  )

  const site = safeHttpUrl(breweryEvent.site)
  const priceMatch = breweryEvent.price?.match(/\$?(\d+(?:\.\d{2})?)/)
  const offers = breweryEvent.price
    ? {
        '@type': 'Offer',
        price: priceMatch ? priceMatch[1] : '0',
        priceCurrency: 'USD',
        availability:
          breweryEvent.status === EventStatus.SOLD_OUT
            ? 'https://schema.org/SoldOut'
            : 'https://schema.org/InStock',
        validFrom: new Date().toISOString(),
        ...(site && { url: site }),
      }
    : complimentaryOffer(site)

  return {
    ...jsonLd,
    description: breweryEvent.summary?.trim() || breweryEvent.title.trim(),
    eventStatus: getEventStatus(breweryEvent.status),
    ...(endDate && { endDate }),
    image: resolveEventImage(breweryEvent.image),
    offers,
    ...(breweryEvent.vendor &&
      breweryEvent.vendor !== breweryEvent.title && {
        performer: organizationPerformer(breweryEvent.vendor, breweryEvent.site),
      }),
  }
}

/**
 * Payload Food format (from Food collection or RecurringFood expansion)
 */
interface PayloadFoodData {
  vendor?: { id?: string; name?: string; site?: string | null; logo?: unknown } | string
  vendorName?: string | null
  date: string
  location?: { slug?: string | null; id?: string } | string
  startTime?: string | null
  isRecurring?: boolean
}

/**
 * Generate JSON-LD for food vendor schedule (treats as an event)
 * @param schedule - The food schedule data (Payload format or FoodVendorSchedule)
 * @param locationLookup - Map of location slugs to PayloadLocation objects
 */
export function generateFoodEventJsonLd(
  schedule: FoodVendorSchedule | PayloadFoodData,
  locationLookup: LocationLookup = new Map(),
) {
  // Check if it's Payload food data (has vendor as object or vendorName)
  const isPayloadFood =
    typeof (schedule as PayloadFoodData).vendor === 'object' ||
    'vendorName' in schedule ||
    'isRecurring' in schedule

  if (isPayloadFood) {
    const payloadFood = schedule as PayloadFoodData

    // Extract vendor name from either vendor object or vendorName field
    const vendorName =
      typeof payloadFood.vendor === 'object'
        ? payloadFood.vendor?.name
        : payloadFood.vendorName || 'Food Vendor'

    const vendorSite =
      typeof payloadFood.vendor === 'object' ? payloadFood.vendor?.site || undefined : undefined

    if (!vendorName || !payloadFood.date) {
      console.warn('Invalid Payload food data for JSON-LD generation', schedule)
      return createBaseEventJsonLd('Food at Lolev Beer', undefined, locationLookup)
    }

    const locationSlug = locationSlugFromRelation(payloadFood.location)
    const { startDate } = toISO8601(payloadFood.date, payloadFood.startTime ?? undefined)

    const jsonLd = createBaseEventJsonLd(
      `${vendorName} at Lolev Beer`,
      locationSlug,
      locationLookup,
      startDate,
    )

    return {
      ...jsonLd,
      description: `${vendorName} serving food at Lolev Beer`,
      url: vendorSite || `${LOLEV_BASE_URL}/food`,
      image: resolveEventImage(
        typeof payloadFood.vendor === 'object'
          ? getMediaUrl(payloadFood.vendor.logo, 'thumbnail')
          : undefined,
      ),
      offers: { '@type': 'Offer', availability: 'https://schema.org/InStock' },
      performer: organizationPerformer(vendorName, vendorSite),
    }
  }

  // FoodVendorSchedule handling (legacy format)
  const foodSchedule = schedule as FoodVendorSchedule
  if (!foodSchedule.vendor || !foodSchedule.date) {
    console.warn('Invalid food schedule data for JSON-LD generation', foodSchedule)
    return createBaseEventJsonLd('Food at Lolev Beer', undefined, locationLookup)
  }

  const { startDate, endDate } = toISO8601(
    foodSchedule.date,
    foodSchedule.start,
    foodSchedule.finish,
  )
  const location = foodSchedule.location ? locationLookup.get(foodSchedule.location) : undefined
  const locationName = location?.name || 'our location'
  const jsonLd = createBaseEventJsonLd(
    `${foodSchedule.vendor} at Lolev Beer`,
    foodSchedule.location,
    locationLookup,
    startDate,
  )

  return {
    ...jsonLd,
    description:
      foodSchedule.notes ||
      `${foodSchedule.vendor} will be serving food at Lolev Beer ${locationName}`,
    ...(endDate && { endDate }),
    image: resolveEventImage(),
    offers: { '@type': 'Offer', availability: 'https://schema.org/InStock' },
    performer: organizationPerformer(foodSchedule.vendor, foodSchedule.site),
    url: foodSchedule.site || `${LOLEV_BASE_URL}/food`,
  }
}

/**
 * Generate multiple events as an ItemList
 * Useful for event listing pages
 * @param events - Array of events
 * @param locationLookup - Map of location slugs to PayloadLocation objects
 */
export function generateEventListJsonLd(
  events: BreweryEvent[],
  locationLookup: LocationLookup = new Map(),
) {
  // Filter out invalid events
  const validEvents = events.filter((event) => event && event.title && event.date && event.location)

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: validEvents.map((event, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: generateEventJsonLd(event, locationLookup),
    })),
  }
}

/**
 * Create a location lookup map from an array of PayloadLocations
 */
export function createLocationLookup(locations: PayloadLocation[]): LocationLookup {
  return new Map(locations.map((loc) => [loc.slug || loc.id, loc]))
}

/**
 * Serialize JSON-LD to script tag content
 */
export function serializeJsonLd(jsonLd: object): string {
  return JSON.stringify(jsonLd).replace(/</g, '\\u003c')
}

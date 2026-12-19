import { cache } from 'react'
import { LiveEvents } from '@/components/events/live-events'
import { notFound } from 'next/navigation'
import { findLocationBySlug } from '@/lib/config/locations'
import { BreweryEvent } from '@/lib/types/event'
import {
  getCansMenu,
  getCombinedUpcomingFood,
  getUpcomingEventsFromPayload,
  transformPayloadEventToBreweryEvent,
  extractVendorInfo,
  getAllLocations,
} from '@/lib/utils/payload-api'
import type { PayloadMenu } from '@/lib/utils/payload-api'
import { LIVE_DISPLAY_META, NOINDEX_ROBOTS, pageOpenGraph } from '@/lib/utils/seo'

// Warm current taprooms at build time. Former slugs and new taprooms still
// resolve on demand through the same alias-aware lookup.
export const revalidate = 60

export async function generateStaticParams() {
  const locations = await getAllLocations()
  return locations.flatMap(({ slug }) => (slug ? [{ location: slug }] : []))
}

interface EventsDisplayPageProps {
  params: Promise<{
    location: string
  }>
}

export interface FoodItem {
  id: string
  vendor: string
  date: string
  time?: string
  site?: string
  logoUrl?: string
}

/**
 * Fetch events, food, and cans menu for a specific location.
 * Wrapped with React cache() to deduplicate between generateMetadata and page render.
 */
const getDataByLocation = cache(
  async (
    locationSlug: string,
  ): Promise<{
    events: BreweryEvent[]
    food: FoodItem[]
    cansMenu: PayloadMenu | null
    locationName: string
    /** Current slug, even when the request used an alias. */
    locationSlug: string
  } | null> => {
    const key = locationSlug.toLowerCase()

    // Match the current slug or a former one: TV kiosks bookmarked before a
    // rename keep rendering the board (no redirect). A slug beats an alias.
    // The cached list, so the board's 60-second regeneration skips Mongo.
    const location = findLocationBySlug(await getAllLocations(), key)
    if (!location?.slug) {
      return null
    }
    const slug = location.slug

    // Fetch events, food (individual + recurring), and cans menu in parallel
    const [eventDocs, combinedFood, cansMenu] = await Promise.all([
      getUpcomingEventsFromPayload(slug, 20),
      getCombinedUpcomingFood(slug, 20),
      getCansMenu(slug),
    ])

    const events: BreweryEvent[] = eventDocs.map((event) =>
      transformPayloadEventToBreweryEvent(event, slug, location.name),
    )

    const food: FoodItem[] = combinedFood.map((entry) => {
      const { name, site, logoUrl } = extractVendorInfo(entry.vendor)
      const dateStr = typeof entry.date === 'string' ? entry.date.split('T')[0] : entry.date
      const time =
        ('startTime' in entry ? entry.startTime : 'time' in entry ? entry.time : undefined) ??
        undefined

      return {
        id: typeof entry.id === 'string' ? entry.id : String(entry.id),
        vendor: name || 'Unknown',
        date: dateStr,
        time: time,
        site,
        logoUrl,
      }
    })

    return {
      events,
      food,
      cansMenu,
      locationName: location.name,
      locationSlug: slug,
    }
  },
)

export default async function EventsDisplayPage({ params }: EventsDisplayPageProps) {
  const { location } = await params
  const data = await getDataByLocation(location)

  if (!data) {
    notFound()
  }

  return (
    <LiveEvents
      location={data.locationSlug}
      initialEvents={data.events}
      initialFood={data.food}
      cansMenu={data.cansMenu}
      initialLocationName={data.locationName}
    />
  )
}

export async function generateMetadata({ params }: EventsDisplayPageProps) {
  const { location } = await params
  const data = await getDataByLocation(location)

  if (!data) {
    return {
      title: 'Not Found',
      robots: NOINDEX_ROBOTS,
    }
  }

  const hasEvents = data.events.length > 0
  const hasFood = data.food.length > 0
  let title = `Events - ${data.locationName}`
  if (hasEvents && hasFood) {
    title = `Food & Events - ${data.locationName}`
  } else if (hasFood) {
    title = `Food - ${data.locationName}`
  }

  const description = `Upcoming food and events at ${data.locationName}`
  return {
    title,
    description,
    robots: NOINDEX_ROBOTS,
    openGraph: pageOpenGraph(`${title} • Lolev Beer`, description),
    other: { [LIVE_DISPLAY_META]: 'ready' },
  }
}

import { Metadata } from 'next'
import { JsonLd } from '@/components/seo/json-ld'
import { FoodPageClient } from './food-page-client'
import { FoodVendorSchedule, DayOfWeek } from '@/lib/types/food'
import { extractVendorInfo, getAllLocations, getAllUpcomingFood } from '@/lib/utils/payload-api'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { createLocationLookup, generateFoodEventJsonLd } from '@/lib/utils/json-ld'
import { PageTransition } from '@/components/motion'
import { foodDescription } from '@/lib/utils/seo'
import { buildPageMetadata } from '@/lib/seo/resolve-metadata'
import { toFoodPageSchedules } from '@/lib/utils/public-client-payloads'
import { getHubIntro } from '@/lib/utils/site-seo'

export async function generateMetadata(): Promise<Metadata> {
  const locations = await getAllLocations()
  const description = foodDescription(locations)
  return buildPageMetadata({
    fallbackTitle: 'Food',
    fallbackDescription: description,
    canonicalPath: '/food',
    hubKey: 'food',
  })
}

// Revalidate every hour
export const revalidate = 3600

export default async function FoodPage() {
  const [locations, intro] = await Promise.all([getAllLocations(), getHubIntro('food')])
  const entries = await getAllUpcomingFood(locations)
  const locationsById = new Map(locations.map((location) => [location.id, location]))
  const schedules: FoodVendorSchedule[] = entries.map((entry) => {
    const date = entry.date.split('T')[0]
    const [year, month, day] = date.split('-').map(Number)
    const dayNumber = new Date(year, month - 1, day, 12).getDay()
    const location =
      'isRecurring' in entry
        ? locationsById.get(entry.location)
        : (typeof entry.location === 'object' && entry.location) || undefined
    const vendor = extractVendorInfo(entry.vendor)
    const start = 'isRecurring' in entry ? '' : entry.startTime || ''

    return {
      vendor: vendor.name,
      date,
      time: start,
      site: vendor.site,
      logoUrl: vendor.logoUrl,
      day: DayOfWeek[WEEKDAYS_FROM_SUNDAY[dayNumber].toUpperCase() as keyof typeof DayOfWeek],
      start,
      finish: '',
      dayNumber,
      location: location?.slug || '',
      locationName: location?.name,
      specialEvent: false,
    }
  })
  const locationLookup = createLocationLookup(locations)

  const validSchedules = schedules.filter(
    (schedule) => schedule && schedule.vendor && schedule.date && schedule.location,
  )
  const jsonLd =
    validSchedules.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: validSchedules.map((schedule, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: generateFoodEventJsonLd(schedule, locationLookup),
          })),
        }
      : null

  return (
    <>
      {/* JSON-LD structured data for all locations */}
      {jsonLd && <JsonLd data={jsonLd} />}

      <PageTransition>
        {/* Full schedules feed the JSON-LD above; the client only gets rendered fields. */}
        <FoodPageClient initialSchedules={toFoodPageSchedules(schedules)} intro={intro} />
      </PageTransition>
    </>
  )
}

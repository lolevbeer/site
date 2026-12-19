import { getMenusAndSchedules } from '@/lib/utils/homepage-data'
import { buildMarketingCopy } from '@/lib/utils/marketing-copy'
import { getAllLocations, getComingSoonBeers } from '@/lib/utils/payload-api'

// Same public data as the homepage, with a longer schedule for #marketing.
export async function GET(): Promise<Response> {
  const locationsPromise = getAllLocations()
  const [locations, menus, comingSoonBeers] = await Promise.all([
    locationsPromise,
    locationsPromise.then((locations) => getMenusAndSchedules(locations, 10)),
    getComingSoonBeers(),
  ])
  return Response.json(buildMarketingCopy({ locations, ...menus, comingSoonBeers }))
}

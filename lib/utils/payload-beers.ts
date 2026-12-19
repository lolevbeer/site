/**
 * Beer data utilities using Payload CMS
 * Fetches beers and enriches them with menu availability data
 */

import { Beer } from '@/lib/types/beer'
import { getAllBeersFromPayload, getMenusByLocation, getAllLocations } from './payload-api'
import { getBeersWithAvailability } from './payload-adapter'
import { cache } from 'react'

/**
 * Get all beers from Payload CMS with availability data
 */
export const getAllBeers = cache(async (): Promise<Beer[]> => {
  const [payloadBeers, menusByLocation] = await Promise.all([
    getAllBeersFromPayload(),
    getAllLocations().then((locations) =>
      Promise.all(locations.map((loc) => getMenusByLocation(loc.slug || loc.id))),
    ),
  ])

  const allMenus = menusByLocation.flat()

  return getBeersWithAvailability(payloadBeers, allMenus)
})

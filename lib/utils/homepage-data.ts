/**
 * Consolidated homepage data fetching.
 * Single source of truth for all homepage data requirements.
 */

import { cache } from 'react';
import {
  getDraftMenu,
  getCansMenu,
  getComingSoonBeers,
  getAllLocations,
  getWeeklyHoursWithHolidays,
  getUpcomingEventsFromPayload,
  getCombinedUpcomingFood,
  type WeeklyHoursDay,
} from './payload-api';
import { getSiteContent } from './site-content';
import { arrayToLocationMap } from './array-helpers';
import { extractBeerFromMenuItem, extractProductFromMenuItem } from './menu-item-utils';
import type { Menu as PayloadMenu, Event as PayloadEvent, Location as PayloadLocation } from '@/src/payload-types';

/** Inferred types from API functions */
type ComingSoonEntry = Awaited<ReturnType<typeof getComingSoonBeers>>[number];
type CombinedFood = Awaited<ReturnType<typeof getCombinedUpcomingFood>>[number];

/** Next event summary for quick info display */
export interface NextEventInfo {
  name: string;
  date: string;
  location: string;
}

export interface HomePageData {
  // Core data
  locations: PayloadLocation[];
  comingSoonBeers: ComingSoonEntry[];
  siteContent: Awaited<ReturnType<typeof getSiteContent>>;

  // Location-specific data
  draftMenusByLocation: Record<string, PayloadMenu | null>;
  cansMenusByLocation: Record<string, PayloadMenu | null>;
  eventsByLocation: Record<string, PayloadEvent[]>;
  foodByLocation: Record<string, CombinedFood[]>;
  weeklyHours: Record<string, WeeklyHoursDay[]>;

  // Derived data for components
  beerCount: Record<string, number>;
  cansCount: Record<string, number>;
  allEvents: PayloadEvent[];
  allFood: CombinedFood[];
  nextEvent: NextEventInfo | null;
}

/**
 * Fetch weekly hours for all locations.
 * Shared helper used by both homepage data and layout.
 */
export async function getWeeklyHoursForLocations(
  locations: PayloadLocation[]
): Promise<Record<string, WeeklyHoursDay[]>> {
  const entries = await Promise.all(
    locations.map(async (location) => {
      const hours = await getWeeklyHoursWithHolidays(location.id);
      return [location.slug || location.id, hours] as const;
    })
  );
  return Object.fromEntries(entries);
}

/** Extract next event info from array of events */
function deriveNextEvent(events: PayloadEvent[]): NextEventInfo | null {
  if (events.length === 0) return null;

  const event = events[0];
  const location = event.location;
  const locationSlug = typeof location === 'object'
    ? (location.slug || location.name || '')
    : (typeof location === 'string' ? location : '');

  return {
    name: event.organizer,
    date: event.date,
    location: locationSlug,
  };
}

/** Home shows three entries per location; the on-demand marketing view needs ten. */
export async function getMenusAndSchedules(locations: PayloadLocation[], limit: number) {
  const slugs = locations.map((location) => location.slug || location.id);
  const [draft, cans, events, food] = await Promise.all([
    Promise.all(slugs.map(getDraftMenu)),
    Promise.all(slugs.map(getCansMenu)),
    Promise.all(slugs.map((slug) => getUpcomingEventsFromPayload(slug, limit))),
    Promise.all(slugs.map((slug) => getCombinedUpcomingFood(slug, limit))),
  ]);
  return {
    draftMenusByLocation: arrayToLocationMap(slugs, draft),
    cansMenusByLocation: arrayToLocationMap(slugs, cans),
    eventsByLocation: arrayToLocationMap(slugs, events),
    foodByLocation: arrayToLocationMap(slugs, food),
  };
}

export const getHomePageData = cache(async (): Promise<HomePageData> => {
  const locationsPromise = getAllLocations();
  const [locations, menus, weeklyHours, comingSoonBeers, siteContent] = await Promise.all([
    locationsPromise,
    locationsPromise.then((locations) => getMenusAndSchedules(locations, 3)),
    locationsPromise.then(getWeeklyHoursForLocations),
    getComingSoonBeers(),
    getSiteContent(),
  ]);
  const { draftMenusByLocation, cansMenusByLocation, eventsByLocation, foodByLocation } = menus;
  const locationSlugs = Object.keys(draftMenusByLocation);

  // Derive additional data needed by components
  // Only count items that have a beer or product assigned (exclude empty slots)
  const countFilledItems = (menusByLocation: Record<string, PayloadMenu | null>) =>
    Object.fromEntries(
      locationSlugs.map((slug) => {
        const items = menusByLocation[slug]?.items;
        if (!items) return [slug, 0];
        return [
          slug,
          items.filter(
            (item) =>
              extractBeerFromMenuItem(item) !== null || extractProductFromMenuItem(item) !== null
          ).length,
        ];
      })
    ) as Record<string, number>;
  const beerCount = countFilledItems(draftMenusByLocation);
  const cansCount = countFilledItems(cansMenusByLocation);
  const allEvents = Object.values(eventsByLocation).flat()
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const allFood = Object.values(foodByLocation).flat();
  const nextEvent = deriveNextEvent(allEvents);

  return {
    locations,
    comingSoonBeers,
    siteContent,
    ...menus,
    weeklyHours,
    beerCount,
    cansCount,
    allEvents,
    allFood,
    nextEvent,
  };
});

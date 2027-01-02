'use server'

import {
  EVENT_MANAGER_ROLES,
  FOOD_MANAGER_ROLES,
  SCHEDULE_READER_ROLES,
  type Role,
} from '@/src/access/roles'
import type { FoodVendor } from '@/src/payload-types'
import { loadQuote, loadRates } from '@/lib/bookings/load'
import type { BookingRequest, QuoteResult } from '@/lib/bookings/quote'
import {
  EVENT_INQUIRY_DRINKS,
  EVENT_INQUIRY_MAX_HEADCOUNT,
  EVENT_INQUIRY_START_TIMES,
} from '@/lib/events/inquiry'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { getAuthorizedPayload, type AuthorizedPayload } from '@/src/utils/authorized-payload'
import { relationshipId } from '@/src/utils/relationship-id'
import {
  dayBounds,
  exclusionTimestamp,
  getRecurringFoodState,
  RECURRING_YEAR_MAX,
  RECURRING_YEAR_MIN,
  recurringOccurrences,
  scheduleYearFilter,
} from '@/src/utils/recurring-food'

/**
 * Server actions for admin components using the Payload Local API.
 * Every action authenticates the incoming request and explicitly enables
 * Payload access control (`overrideAccess: false` plus the user; see
 * AGENTS.md, Access control).
 */

function requireIdentifier(value: string, label: string): string {
  const normalized = typeof value === 'string' ? value.trim() : ''
  if (normalized.length === 0 || normalized.length > 128) {
    throw new Error(`Invalid ${label}`)
  }

  return normalized
}

function requireDateOnly(value: string): string {
  const match = typeof value === 'string' ? value.match(/^(\d{4}-\d{2}-\d{2})/) : null
  const parsed = match ? new Date(`${match[1]}T00:00:00.000Z`) : null
  if (
    !match ||
    !parsed ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== match[1]
  ) {
    throw new Error('Invalid date')
  }

  return match[1]
}

function requireYear(value: number): number {
  if (!Number.isInteger(value) || value < RECURRING_YEAR_MIN || value > RECURRING_YEAR_MAX) {
    throw new Error('Invalid year')
  }

  return value
}

function requireOneOf<T extends string>(value: string, options: readonly T[], label: string): T {
  if (!options.includes(value as T)) {
    throw new Error(`Invalid ${label}`)
  }
  return value as T
}

/**
 * Helper to extract vendor data from a polymorphic vendor field
 * Handles both populated (object) and unpopulated (string ID) cases
 */
function extractVendorData(
  vendor: FoodVendor | string | null | undefined,
  fallbackName?: string | null,
): { id: string; name: string } {
  if (typeof vendor === 'object' && vendor !== null) {
    return { id: vendor.id, name: vendor.name }
  }
  return { id: vendor || '', name: fallbackName || 'Unknown' }
}

export interface SimpleLocation {
  id: string
  name: string
  slug: string
}

export interface SimpleFoodVendor {
  id: string
  name: string
}

export interface FoodEvent {
  id: string
  date: string
  vendorId: string
  vendorName: string
}

function requireWholeNumber(value: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`Invalid ${label}`)
  }

  return value
}

/** Price a made-up booking for the "Try a booking" calculator, reading as the viewer. */
export async function tryBooking(booking: BookingRequest): Promise<QuoteResult> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  const request: BookingRequest = {
    taproom: requireIdentifier(booking.taproom, 'taproom'),
    date: requireDateOnly(booking.date),
    startTime: requireOneOf(booking.startTime, EVENT_INQUIRY_START_TIMES, 'start time'),
    hours: requireWholeNumber(booking.hours, 12, 'hours'),
    guests: requireWholeNumber(booking.guests, EVENT_INQUIRY_MAX_HEADCOUNT, 'guests'),
    drinks: requireOneOf(
      booking.drinks,
      EVENT_INQUIRY_DRINKS.map(({ value }) => value),
      'drinks',
    ),
    companyPaid: booking.companyPaid === true,
    spillover: typeof booking.spillover === 'boolean' ? booking.spillover : null,
  }

  return loadQuote(payload, request, { overrideAccess: false, user })
}

export interface BookingSpaceOption {
  name: string
  /** Location ID. */
  taproom: string
}

/** The rooms an event can hold, from Booking Rates. Spaces that block nothing (tables) are left out. */
export async function getBookingSpaces(): Promise<BookingSpaceOption[]> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  const saved = await loadRates(payload, { overrideAccess: false, user })
  return (saved?.rates.spaces ?? [])
    .filter(({ blocks }) => blocks !== 'nothing')
    .map(({ name, taproom }) => ({ name, taproom: relationshipId(taproom) }))
}

/**
 * Get all active locations.
 */
export async function getActiveLocations(): Promise<SimpleLocation[]> {
  const { payload, user } = await getAuthorizedPayload(SCHEDULE_READER_ROLES)

  const result = await payload.find({
    collection: 'locations',
    where: {
      active: { equals: true },
    },
    sort: 'name',
    limit: 100,
    overrideAccess: false,
    user,
  })

  return result.docs.map((loc) => ({
    id: loc.id,
    name: loc.name,
    slug: loc.slug || loc.id,
  }))
}

/**
 * Get a food vendor by ID
 */
export async function getFoodVendor(id: string): Promise<SimpleFoodVendor | null> {
  const { payload, user } = await getAuthorizedPayload(SCHEDULE_READER_ROLES)
  const vendorId = requireIdentifier(id, 'vendor ID')

  try {
    const vendor = await payload.findByID({
      collection: 'food-vendors',
      id: vendorId,
      overrideAccess: false,
      user,
    })

    return vendor ? { id: vendor.id, name: vendor.name } : null
  } catch {
    return null
  }
}

/**
 * Get multiple food vendors by IDs using a single batch query
 */
export async function getFoodVendorsByIds(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  if (ids.length > 100) throw new Error('Too many vendor IDs')

  const vendorIds = [...new Set(ids.map((id) => requireIdentifier(id, 'vendor ID')))]
  const { payload, user } = await getAuthorizedPayload(SCHEDULE_READER_ROLES)
  const names: Record<string, string> = {}

  // Single batch query instead of N individual queries
  const result = await payload.find({
    collection: 'food-vendors',
    where: { id: { in: vendorIds } },
    limit: vendorIds.length,
    overrideAccess: false,
    user,
  })

  // Map results by ID
  for (const vendor of result.docs) {
    names[vendor.id] = vendor.name
  }

  // Mark any missing IDs as Unknown
  for (const id of vendorIds) {
    if (!names[id]) {
      names[id] = 'Unknown'
    }
  }

  return names
}

/**
 * Get the individually dated food events for one location and calendar year.
 */
export async function getFoodForLocationYear(
  locationId: string,
  year: number,
): Promise<FoodEvent[]> {
  const { payload, user } = await getAuthorizedPayload(SCHEDULE_READER_ROLES)
  const validLocationId = requireIdentifier(locationId, 'location ID')
  const validYear = requireYear(year)

  const result = await payload.find({
    collection: 'food',
    where: {
      and: [
        { location: { equals: validLocationId } },
        { date: { greater_than_equal: `${validYear}-01-01T00:00:00.000Z` } },
        { date: { less_than_equal: `${validYear}-12-31T23:59:59.999Z` } },
      ],
    },
    sort: 'date',
    pagination: false,
    select: { date: true, vendor: true, vendorName: true },
    populate: { 'food-vendors': { name: true } },
    depth: 1,
    overrideAccess: false,
    user,
  })

  return result.docs.map((doc) => {
    const { id: vendorId, name: vendorName } = extractVendorData(
      doc.vendor as FoodVendor | string,
      doc.vendorName,
    )

    return {
      id: doc.id,
      date: doc.date,
      vendorId,
      vendorName,
    }
  })
}

/**
 * Get recurring food global data
 */
export async function getRecurringFoodData(year: number = new Date().getFullYear()): Promise<{
  year: number
  schedules: Record<string, Record<string, Record<string, string | null>>>
  exclusions: Record<string, string[]>
}> {
  const { payload, user } = await getAuthorizedPayload(SCHEDULE_READER_ROLES)
  const validYear = requireYear(year)

  const data = await getRecurringFoodState(payload, {
    overrideAccess: false,
    user,
    year: validYear,
  })

  return {
    year: data.year,
    schedules: data.schedules,
    exclusions: data.exclusions,
  }
}

/** Grid edits write the normalized collections, so the migration must have run first. */
async function requireNormalizedRecurringFood({ payload, user }: AuthorizedPayload): Promise<void> {
  const recurringFood = await payload.findGlobal({
    slug: 'recurring-food',
    depth: 0,
    overrideAccess: false,
    user,
  })
  if (!recurringFood.normalizedAt) {
    throw new Error('Run the recurring food migration before editing the grid')
  }
}

/** Update one grid slot in the normalized schedule collection. */
export async function setRecurringFoodSchedule(
  year: number,
  locationId: string,
  day: string,
  occurrence: string,
  vendorId: string | null,
): Promise<void> {
  const { payload, user } = await getAuthorizedPayload(FOOD_MANAGER_ROLES)
  const validYear = requireYear(year)
  const validLocationId = requireIdentifier(locationId, 'location ID')
  const validDay = requireOneOf(day, WEEKDAYS_FROM_SUNDAY, 'recurring day')
  const validOccurrence = requireOneOf(occurrence, recurringOccurrences, 'recurring occurrence')
  const validVendorId = vendorId === null ? null : requireIdentifier(vendorId, 'vendor ID')
  await requireNormalizedRecurringFood({ payload, user })

  const existing = await payload.find({
    collection: 'recurring-food-schedules',
    where: {
      and: [
        { location: { equals: validLocationId } },
        scheduleYearFilter(validYear),
        { day: { equals: validDay } },
        { occurrence: { equals: validOccurrence } },
      ],
    },
    depth: 0,
    limit: 1,
    overrideAccess: false,
    user,
  })
  const current = existing.docs[0]

  if (validVendorId && current) {
    await payload.update({
      collection: 'recurring-food-schedules',
      id: current.id,
      // year included to lazily backfill legacy year-less rows on first edit.
      data: { vendor: validVendorId, active: true, year: validYear },
      overrideAccess: false,
      user,
    })
  } else if (validVendorId) {
    await payload.create({
      collection: 'recurring-food-schedules',
      data: {
        location: validLocationId,
        vendor: validVendorId,
        year: validYear,
        day: validDay,
        occurrence: validOccurrence,
        active: true,
      },
      overrideAccess: false,
      user,
    })
  } else if (current) {
    await payload.delete({
      collection: 'recurring-food-schedules',
      id: current.id,
      overrideAccess: false,
      user,
    })
  }
}

/**
 * Add or remove one occurrence exclusion while preserving the grid workflow.
 */
export async function setRecurringFoodExclusion(
  locationId: string,
  date: string,
  excluded: boolean,
): Promise<void> {
  const { payload, user } = await getAuthorizedPayload(FOOD_MANAGER_ROLES)
  const validLocationId = requireIdentifier(locationId, 'location ID')
  const dateOnly = requireDateOnly(date)
  const { start: startOfDay, end: endOfDay } = dayBounds(dateOnly)
  await requireNormalizedRecurringFood({ payload, user })

  const existing = await payload.find({
    collection: 'recurring-food-exclusions',
    where: {
      and: [
        { location: { equals: validLocationId } },
        { date: { greater_than_equal: startOfDay } },
        { date: { less_than_equal: endOfDay } },
      ],
    },
    depth: 0,
    limit: 1,
    overrideAccess: false,
    user,
  })
  const current = existing.docs[0]

  if (excluded && !current) {
    await payload.create({
      collection: 'recurring-food-exclusions',
      data: { location: validLocationId, date: exclusionTimestamp(dateOnly) },
      overrideAccess: false,
      user,
    })
  } else if (!excluded && current) {
    await payload.delete({
      collection: 'recurring-food-exclusions',
      id: current.id,
      overrideAccess: false,
      user,
    })
  }
}

/**
 * Get food events for a specific date and location.
 *
 * Queried as a whole-day range rather than an equality match: food dates are
 * stored as timestamps (imports land at local noon), so `equals 'YYYY-MM-DD'`
 * matches nothing and the conflict warning would silently never fire.
 */
export async function getFoodOnDate(
  date: string,
  locationId: string,
): Promise<{ id: string; vendorId: string; vendorName: string }[]> {
  return readFoodOnDate(date, locationId, FOOD_MANAGER_ROLES)
}

async function readFoodOnDate(
  date: string,
  locationId: string,
  allowedRoles: Role[],
): Promise<{ id: string; vendorId: string; vendorName: string }[]> {
  const { payload, user } = await getAuthorizedPayload(allowedRoles)
  const { start: startOfDay, end: endOfDay } = dayBounds(requireDateOnly(date))
  const validLocationId = requireIdentifier(locationId, 'location ID')

  const result = await payload.find({
    collection: 'food',
    where: {
      and: [
        { date: { greater_than_equal: startOfDay } },
        { date: { less_than_equal: endOfDay } },
        { location: { equals: validLocationId } },
      ],
    },
    depth: 1,
    limit: 100,
    overrideAccess: false,
    user,
  })

  return result.docs.map((doc) => {
    const { id: vendorId, name: vendorName } = extractVendorData(
      doc.vendor as FoodVendor | string,
      doc.vendorName,
    )

    return {
      id: doc.id,
      vendorId,
      vendorName,
    }
  })
}

/**
 * Get site content global data
 */
export async function getSiteContentData(): Promise<{
  distributorPaUrl?: string
  distributorOhUrl?: string
}> {
  const { payload, user } = await getAuthorizedPayload(['admin'])

  const data = await payload.findGlobal({
    slug: 'site-content',
    overrideAccess: false,
    user,
  })

  return {
    distributorPaUrl: data.distributorPaUrl as string | undefined,
    distributorOhUrl: data.distributorOhUrl as string | undefined,
  }
}

export interface EventOnDate {
  id: string
  organizer: string
  visibility: string
}

/**
 * Get events on a specific date for a location
 */
export async function getEventsOnDate(dateStr: string, locationId: string): Promise<EventOnDate[]> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  const validLocationId = requireIdentifier(locationId, 'location ID')

  const { start: startOfDay, end: endOfDay } = dayBounds(requireDateOnly(dateStr))

  const result = await payload.find({
    collection: 'events',
    where: {
      and: [
        { date: { greater_than_equal: startOfDay } },
        { date: { less_than_equal: endOfDay } },
        { location: { equals: validLocationId } },
      ],
    },
    depth: 0,
    limit: 100,
    overrideAccess: false,
    user,
  })

  return result.docs.map((doc) => ({
    id: doc.id,
    organizer: doc.organizer || 'Unknown',
    visibility: doc.visibility || 'public',
  }))
}

export interface FoodOnDateWithType {
  id: string
  vendorName: string
  type: 'individual'
}

/**
 * Get food events on a specific date for a location (with date range)
 */
export async function getFoodOnDateRange(
  dateStr: string,
  locationId: string,
): Promise<FoodOnDateWithType[]> {
  const food = await readFoodOnDate(dateStr, locationId, EVENT_MANAGER_ROLES)
  return food.map(({ id, vendorName }) => ({
    id,
    vendorName,
    type: 'individual',
  }))
}

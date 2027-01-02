/**
 * Gathers what `quoteBooking` needs from Payload (current rates, open hours and
 * the day's events) and prices a request. Callers say which identity the reads
 * run as: the public form is system code, the admin calculator is its viewer.
 */
import type { Payload } from 'payload'
import type { HolidayHour, Location, User } from '@/src/payload-types'
import { expandRecurringEvents, mergeScheduledEvents } from '@/src/utils/recurring-events'
import { scheduleYearFilter } from '@/src/utils/recurring-food'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { clockFromStoredTime, EST_TIMEZONE, getESTMidnightISO } from '@/lib/utils/date'
import { addDays, dayOfWeek } from '@/lib/utils/schedule-heatmap'
import {
  easternInstant,
  quoteBooking,
  spaceChoices,
  type BookingCalendar,
  type BookingQuote,
  type BookingRequest,
  type QuoteResult,
  type VersionedRates,
} from './quote'

export type Identity = { overrideAccess: boolean; user?: User }

/** Two stored times as instants on `date`; an end at or before the start is the next day. */
function spanOn(date: string, startClock: string, endClock: string): { start: Date; end: Date } {
  const endDate = endClock <= startClock ? addDays(date, 1) : date
  return { start: easternInstant(date, startClock), end: easternInstant(endDate, endClock) }
}

/** Special Hours win over the weekly hours; null when closed. */
function openHours(
  date: string,
  location: Location,
  special: HolidayHour | undefined,
): BookingCalendar['open'] {
  if (special?.type === 'closed') return null
  const hours = special ? special.hours : location[WEEKDAYS_FROM_SUNDAY[dayOfWeek(date)]]
  const open = clockFromStoredTime(hours?.open, EST_TIMEZONE)
  const close = clockFromStoredTime(hours?.close, EST_TIMEZONE)
  return open && close ? spanOn(date, open, close) : null
}

/**
 * The saved rates, read from a stored version so the rates and the version ID
 * can't come from two different saves: the newest, or `version` if it still
 * exists. Null until rates are saved once.
 */
export async function loadRates(
  payload: Payload,
  as: Identity,
  version?: string,
): Promise<VersionedRates | null> {
  const { docs } = await payload.findGlobalVersions({
    slug: 'booking-rates',
    where: version ? { id: { equals: version } } : {},
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    overrideAccess: as.overrideAccess,
    user: as.user,
  })
  return docs[0] ? { version: String(docs[0].id), rates: docs[0].version } : null
}

/**
 * The day's open hours and events. `own` holds the IDs of the booking's own event
 * and invoice: an event with either is the booking itself, so it can't clash.
 */
export async function loadCalendar(
  payload: Payload,
  { taproom, date }: Pick<BookingRequest, 'taproom' | 'date'>,
  as: Identity,
  own: string[] = [],
): Promise<BookingCalendar> {
  const nextDate = addDays(date, 1)
  const [location, special, oneOff, recurring] = await Promise.all([
    payload.findByID({
      collection: 'locations',
      id: taproom,
      depth: 0,
      overrideAccess: as.overrideAccess,
      user: as.user,
    }),
    payload.find({
      collection: 'holiday-hours',
      // Stored at noon UTC, so bare days bound them.
      where: {
        and: [
          { locations: { contains: taproom } },
          { date: { greater_than_equal: date } },
          { date: { less_than: nextDate } },
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: as.overrideAccess,
      user: as.user,
    }),
    payload.find({
      collection: 'events',
      where: {
        and: [
          { location: { equals: taproom } },
          { date: { greater_than_equal: getESTMidnightISO(date) } },
          { date: { less_than: getESTMidnightISO(nextDate) } },
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: as.overrideAccess,
      user: as.user,
    }),
    payload.find({
      collection: 'recurring-events',
      where: {
        and: [
          { location: { equals: taproom } },
          { active: { equals: true } },
          scheduleYearFilter(Number(date.slice(0, 4))),
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: as.overrideAccess,
      user: as.user,
    }),
  ])

  const events = mergeScheduledEvents(
    oneOff.docs.filter(
      ({ id, invoiceKey }) => !own.includes(id) && !own.includes(invoiceKey ?? ''),
    ),
    expandRecurringEvents(recurring.docs, date, date),
    Infinity,
  )
  return {
    now: new Date(),
    open: openHours(date, location, special.docs.at(-1)),
    busy: events.map((event) => ({
      label: event.organizer,
      // An event with no start or end time takes the rest of the day.
      ...spanOn(
        date,
        clockFromStoredTime(event.startTime, EST_TIMEZONE) || '00:00',
        clockFromStoredTime(event.endTime, EST_TIMEZONE) || '00:00',
      ),
      isPrivate: event.visibility === 'private',
      space: 'space' in event ? event.space : null,
    })),
  }
}

/** Price a request against the saved rates and calendar. */
export async function loadQuote(
  payload: Payload,
  request: BookingRequest,
  as: Identity,
): Promise<QuoteResult> {
  const [rates, calendar] = await Promise.all([
    loadRates(payload, as),
    loadCalendar(payload, request, as),
  ])
  if (!rates) {
    return {
      quote: null,
      choices: [],
      reasons: [{ code: 'no-rate', message: 'No booking rates are saved yet.' }],
    }
  }
  return quoteBooking(request, rates, calendar)
}

/** Both prices when the booking can be spillover or a buyout; otherwise none. */
export async function loadSpaceChoices(
  payload: Payload,
  request: BookingRequest,
  as: Identity,
): Promise<BookingQuote[]> {
  const rates = await loadRates(payload, as)
  return rates ? spaceChoices(request, rates) : []
}

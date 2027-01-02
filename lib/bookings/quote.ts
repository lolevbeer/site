/**
 * Prices a private event. `quoteBooking` is pure: the same request, rates and
 * calendar always give the same result, in integer cents. The admin calculator
 * and the /private-events form both use it; a price from a browser is never used.
 *
 * It returns a quote, reasons for staff to look first, or both. Only a booking
 * that matches no single rate has no quote.
 */
import { fromZonedTime } from 'date-fns-tz'
import type { BookingRate } from '@/src/payload-types'
import { relationshipId } from '@/src/utils/relationship-id'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { EST_TIMEZONE, getDateEST } from '@/lib/utils/date'
import { formatTime } from '@/lib/utils/formatters'
import { addDays, dayOfWeek } from '@/lib/utils/schedule-heatmap'

type Space = NonNullable<BookingRate['spaces']>[number]
type Adjustment = NonNullable<BookingRate['adjustments']>[number]

export interface BookingRequest {
  /** Location ID. */
  taproom: string
  /** YYYY-MM-DD in Pittsburgh. */
  date: string
  /** HH:MM, 24-hour, Pittsburgh time. */
  startTime: string
  hours: number
  guests: number
  drinks: 'host-tab' | 'guests-pay' | 'not-sure'
  companyPaid: boolean
}

/** Saved rates and the ID of the version they came from. */
export interface VersionedRates {
  version: string
  rates: Pick<BookingRate, 'spaces' | 'adjustments' | 'settings'>
}

interface Span {
  start: Date
  end: Date
}

export interface BusyTime extends Span {
  label: string
  /** A private event may be using any space; a public one only rules out a buyout. */
  blocks: 'everything' | 'buyouts'
}

/** What the taproom has on the requested day. */
export interface BookingCalendar {
  now: Date
  /** Null when closed. */
  open: Span | null
  busy: BusyTime[]
}

export interface BookingQuote {
  rateVersion: string
  space: string
  /** What makes up the rental; adds up to `rentalCents`. */
  lines: { label: string; cents: number }[]
  rentalCents: number
  /** Null when there is no bar minimum. */
  barMinimumCents: number | null
  /** How the bar minimum was worked out, one rule per entry. */
  barMinimumRules: string[]
  tabTaxPercent: number
  instantCheckout: boolean
}

export interface ReviewReason {
  code:
    | 'no-rate'
    | 'several-rates'
    | 'too-many-guests'
    | 'weekday'
    | 'outside-hours'
    | 'date-clash'
    | 'short-notice'
    | 'company-paying'
    | 'drinks-undecided'
  message: string
}

// A type, not an interface, so Payload's json field accepts it.
export type QuoteResult = {
  quote: BookingQuote | null
  /** Why staff should look before this is booked; empty when they need not. */
  reasons: ReviewReason[]
}

const MS_PER_MINUTE = 60_000

/** Whole dollars without decimals: 120000 is "$1,200". */
export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  })
}

const toCents = (dollars: number | null | undefined) => Math.round((dollars ?? 0) * 100)

/** The instant of a Pittsburgh clock time, daylight saving included. */
export function easternInstant(date: string, clock: string): Date {
  return fromZonedTime(`${date}T${clock}:00`, EST_TIMEZONE)
}

const weekdayOf = (date: string) => WEEKDAYS_FROM_SUNDAY[dayOfWeek(date)]

/** Find the one space this booking gets, or why there isn't exactly one. */
function pickSpace(
  request: BookingRequest,
  end: Date,
  spaces: Space[],
): { space: Space } | { reason: ReviewReason } {
  const atTaproom = spaces.filter((space) => relationshipId(space.taproom) === request.taproom)
  const fits = atTaproom.filter(
    (space) =>
      request.guests >= space.minGuests &&
      request.guests <= (space.maxGuests ?? Infinity) &&
      (!space.latestEnd || end <= easternInstant(request.date, space.latestEnd)),
  )
  // A daytime rate the booking qualifies for beats the all-day one.
  const daytime = fits.filter((space) => space.latestEnd)
  const matches = daytime.length > 0 ? daytime : fits

  if (matches.length === 1) return { space: matches[0] }
  if (matches.length > 1) {
    const names = matches.map(({ name }) => name).join(', ')
    return { reason: { code: 'several-rates', message: `More than one rate matches: ${names}.` } }
  }
  const limit = Math.max(0, ...atTaproom.map((space) => space.maxGuests ?? Infinity))
  if (limit > 0 && request.guests > limit) {
    return {
      reason: {
        code: 'too-many-guests',
        message: `${request.guests} guests is over the limit of ${limit}.`,
      },
    }
  }
  return { reason: { code: 'no-rate', message: 'No rate matches this taproom, size and time.' } }
}

/** Blank conditions match every booking. */
function adjustmentApplies(adjustment: Adjustment, space: Space, date: string): boolean {
  const { active, months, weekdays, spaces, startDate, endDate } = adjustment
  if (!active) return false
  if (months?.length && !months.some((month) => Number(month) === Number(date.slice(5, 7)))) {
    return false
  }
  if (weekdays?.length && !weekdays.includes(weekdayOf(date))) return false
  if (spaces?.length && !spaces.includes(space.name)) return false
  if (startDate && date < getDateEST(new Date(startDate))) return false
  return !(endDate && date > getDateEST(new Date(endDate)))
}

/** Each adjustment is worked out from `base`, so their order never matters. */
function adjust(
  base: number,
  adjustments: Adjustment[],
): { total: number; changes: { label: string; cents: number }[] } {
  let total = base
  const changes: { label: string; cents: number }[] = []
  for (const { name, amount, unit } of adjustments) {
    const change = unit === 'percent' ? Math.round((base * amount) / 100) : toCents(amount)
    const cents = Math.max(change, -total) // never below $0
    if (cents === 0) continue
    total += cents
    const percent = `${amount > 0 ? '+' : ''}${amount}%`
    changes.push({ label: unit === 'percent' ? `${name} (${percent})` : name, cents })
  }
  return { total, changes }
}

function priceSpace(
  request: BookingRequest,
  space: Space,
  { version, rates }: VersionedRates,
): BookingQuote {
  const isFriSat = dayOfWeek(request.date) >= 5
  const rate = isFriSat ? space.friSat : space.sunThu
  const { includedHours, extraHourPrice } = rates.settings
  const active = (rates.adjustments ?? []).filter((adjustment) =>
    adjustmentApplies(adjustment, space, request.date),
  )

  const base = toCents(rate.rental)
  const lines = [{ label: `${space.name}, ${isFriSat ? 'Fri–Sat' : 'Sun–Thu'}`, cents: base }]
  let rentalCents = base
  // A free table stays free: no surcharges and no extra hours.
  if (base > 0) {
    const rental = adjust(
      base,
      active.filter(({ appliesTo }) => appliesTo !== 'bar-minimum'),
    )
    lines.push(...rental.changes)
    rentalCents = rental.total

    const extraHours = Math.max(0, request.hours - includedHours)
    const extraCents = extraHours * toCents(extraHourPrice)
    if (extraCents > 0) {
      const unit = extraHours === 1 ? 'hour' : 'hours'
      const each = formatCents(toCents(extraHourPrice))
      lines.push({ label: `${extraHours} extra ${unit} at ${each}`, cents: extraCents })
      rentalCents += extraCents
    }
  }

  const flat = toCents(rate.minimumFlat)
  const perGuest = toCents(rate.minimumPerGuest) * request.guests
  const minimum = adjust(
    Math.max(flat, perGuest),
    active.filter(({ appliesTo }) => appliesTo !== 'rental'),
  )
  const barMinimumRules = [
    flat > 0 && `${formatCents(flat)} flat`,
    perGuest > 0 &&
      `${formatCents(toCents(rate.minimumPerGuest))} × ${request.guests} guests = ${formatCents(perGuest)}`,
    flat > 0 && perGuest > 0 && 'The higher one applies',
    ...minimum.changes.map(({ label, cents }) => `${label}: ${formatCents(cents)}`),
  ].filter((rule) => rule !== false)

  return {
    rateVersion: version,
    space: space.name,
    lines,
    rentalCents,
    barMinimumCents: minimum.total || null,
    barMinimumRules,
    tabTaxPercent: space.tabTaxPercent,
    instantCheckout: Boolean(space.instantCheckout),
  }
}

function formatSpan({ start, end }: Span): string {
  return `${formatTime(start.toISOString())} to ${formatTime(end.toISOString())}`
}

/** What's on at the same time, with `gapMinutes` kept clear on both sides. */
function findClash(
  booking: Span,
  space: Space,
  busy: BusyTime[],
  gapMinutes: number,
): BusyTime | undefined {
  const gap = gapMinutes * MS_PER_MINUTE
  return busy.find(
    (other) =>
      (other.blocks === 'everything' || space.blocks === 'taproom') &&
      booking.start.getTime() < other.end.getTime() + gap &&
      booking.end.getTime() + gap > other.start.getTime(),
  )
}

/** Reasons that hold whichever space the booking gets. */
function requestReasons(
  request: BookingRequest,
  booking: Span,
  { open, now }: BookingCalendar,
  minimumNoticeDays: number,
): ReviewReason[] {
  const reasons: ReviewReason[] = []
  if (!open) {
    reasons.push({ code: 'outside-hours', message: 'The taproom is closed that day.' })
  } else if (booking.start < open.start || booking.end > open.end) {
    reasons.push({ code: 'outside-hours', message: `Open ${formatSpan(open)} that day.` })
  }
  if (request.date < addDays(getDateEST(now), minimumNoticeDays)) {
    reasons.push({
      code: 'short-notice',
      message: `Less than ${minimumNoticeDays} days' notice.`,
    })
  }
  if (request.companyPaid) {
    reasons.push({ code: 'company-paying', message: 'A company is paying.' })
  }
  return reasons
}

/** Reasons that depend on the space. */
function spaceReasons(
  request: BookingRequest,
  booking: Span,
  space: Space,
  busy: BusyTime[],
  gapMinutes: number,
): ReviewReason[] {
  const reasons: ReviewReason[] = []
  if (!space.weekdays.includes(weekdayOf(request.date))) {
    reasons.push({ code: 'weekday', message: `Staff confirm ${space.name} on this day.` })
  }
  const clash = findClash(booking, space, busy, gapMinutes)
  if (clash) {
    reasons.push({
      code: 'date-clash',
      message: `Clashes with ${clash.label}, ${formatSpan(clash)}.`,
    })
  }
  if (space.type === 'buyout' && request.drinks === 'not-sure') {
    reasons.push({ code: 'drinks-undecided', message: 'Drinks are undecided on a buyout.' })
  }
  return reasons
}

export function quoteBooking(
  request: BookingRequest,
  versioned: VersionedRates,
  calendar: BookingCalendar,
): QuoteResult {
  const { spaces, settings } = versioned.rates
  const start = easternInstant(request.date, request.startTime)
  const booking = { start, end: new Date(start.getTime() + request.hours * 60 * MS_PER_MINUTE) }
  const general = requestReasons(request, booking, calendar, settings.minimumNoticeDays)

  const picked = pickSpace(request, booking.end, spaces ?? [])
  if ('reason' in picked) return { quote: null, reasons: [picked.reason, ...general] }

  const { space } = picked
  return {
    quote: priceSpace(request, space, versioned),
    reasons: [
      ...spaceReasons(request, booking, space, calendar.busy, settings.gapMinutes),
      ...general,
    ],
  }
}

/**
 * Prices a private event. `quoteBooking` is pure: the same request, rates and
 * calendar always give the same result, in integer cents. The admin calculator
 * and the /private-events form both use it; a price from a browser is never used.
 *
 * It returns a quote, reasons for staff to look first, or both. A booking that
 * matches no single rate has no quote; when the customer may pick between
 * spillover and a buyout, `choices` has both prices.
 */
import { fromZonedTime } from 'date-fns-tz'
import type { BookingRate } from '@/src/payload-types'
import { relationshipId } from '@/src/utils/relationship-id'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { EST_TIMEZONE, getDateEST } from '@/lib/utils/date'
import { formatCents, formatTime } from '@/lib/utils/formatters'
import { addDays, dayOfWeek } from '@/lib/utils/schedule-heatmap'

type Space = NonNullable<BookingRate['spaces']>[number]
type Adjustment = NonNullable<BookingRate['adjustments']>[number]

export interface BookingSlot {
  /** YYYY-MM-DD in Pittsburgh. */
  date: string
  /** HH:MM, 24-hour, Pittsburgh time. */
  startTime: string
  hours: number
}

export interface BookingRequest extends BookingSlot {
  /** Location ID. */
  taproom: string
  guests: number
  drinks: 'host-tab' | 'guests-pay' | 'not-sure'
  companyPaid: boolean
  /** True for a room plus the open taproom, false for a buyout, blank when not picked. */
  spillover?: boolean | null
}

/** Saved rates and the ID of the version they came from. */
export interface VersionedRates {
  version: string
  rates: Pick<BookingRate, 'spaces' | 'adjustments' | 'taprooms' | 'settings'>
}

interface Span {
  start: Date
  end: Date
}

export interface BusyTime extends Span {
  label: string
  /** A public event only rules out a buyout or spillover. */
  isPrivate: boolean
  /** The space a private event uses. Blank or unknown means the whole taproom. */
  space?: string | null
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
  spaceType: Space['type']
  spillover: boolean
  /** What the customer agreed to about spillover; null without it. */
  spilloverTerms: string | null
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
    | 'space-undecided'
    | 'too-many-guests'
    | 'no-guest-limit'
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
  /** Both prices when the customer still has to pick spillover or a buyout. */
  choices: BookingQuote[]
  /** Why staff should look before this is booked; empty when they need not. */
  reasons: ReviewReason[]
}

const MS_PER_MINUTE = 60_000

const toCents = (dollars: number | null | undefined) => Math.round((dollars ?? 0) * 100)

/** The instant of a Pittsburgh clock time, daylight saving included. */
export function easternInstant(date: string, clock: string): Date {
  return fromZonedTime(`${date}T${clock}:00`, EST_TIMEZONE)
}

const weekdayOf = (date: string) => WEEKDAYS_FROM_SUNDAY[dayOfWeek(date)]

/** A space, and whether the booking is too big for it and spills into the open taproom. */
interface SpacePick {
  space: Space
  spillover: boolean
}

const spacesAt = (taproom: string, spaces: Space[]) =>
  spaces.filter((space) => relationshipId(space.taproom) === taproom)

/** Every space whose guest range and end time fit the booking. */
function matchingSpaces(request: BookingRequest, end: Date, spaces: Space[]): SpacePick[] {
  const { guests } = request
  const fits = spacesAt(request.taproom, spaces)
    .filter(
      ({ minGuests, maxGuests, spilloverMaxGuests, latestEnd }) =>
        guests >= minGuests &&
        guests <= Math.max(maxGuests ?? Infinity, spilloverMaxGuests ?? 0) &&
        (!latestEnd || end <= easternInstant(request.date, latestEnd)),
    )
    .map((space) => ({ space, spillover: guests > (space.maxGuests ?? Infinity) }))
  // A daytime rate the booking qualifies for beats the all-day one.
  const daytime = fits.filter(({ space }) => space.latestEnd)
  const matches = daytime.length > 0 ? daytime : fits

  // The customer's pick only matters when spillover and another space are both possible.
  const isChoice =
    matches.some(({ spillover }) => spillover) && matches.some(({ spillover }) => !spillover)
  if (!isChoice || request.spillover == null) return matches
  return matches.filter(({ spillover }) => spillover === request.spillover)
}

/** Spillover or a buyout: the two matches are a choice for the customer, not a rate mistake. */
const isSpilloverChoice = (matches: SpacePick[]) =>
  matches.length === 2 && matches[0].spillover !== matches[1].spillover

/** What a spillover customer must agree to; saved and put in the contract. */
function spilloverSentence({ name, maxGuests }: Space): string {
  return `The ${name} holds ${maxGuests}. I understand some of my guests will be in the open taproom, which stays open to the public, and seating there isn't reserved.`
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
  { space, spillover }: SpacePick,
  { version, rates }: VersionedRates,
): BookingQuote {
  const isFriSat = dayOfWeek(request.date) >= 5
  const rate = isFriSat ? space.friSat : space.sunThu
  const { includedHours, extraHourPrice } = rates.settings
  const active = (rates.adjustments ?? []).filter((adjustment) =>
    adjustmentApplies(adjustment, space, request.date),
  )

  const base = toCents(rate.rental)
  const name = spillover ? `${space.name} with spillover` : space.name
  const lines = [{ label: `${name}, ${isFriSat ? 'Fri–Sat' : 'Sun–Thu'}`, cents: base }]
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
    const extraCents = Math.round(extraHours * toCents(extraHourPrice))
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
    spaceType: space.type,
    spillover,
    spilloverTerms: spillover ? spilloverSentence(space) : null,
    lines,
    rentalCents,
    barMinimumCents: minimum.total || null,
    barMinimumRules,
    tabTaxPercent: space.tabTaxPercent,
    instantCheckout: Boolean(space.instantCheckout) && guestLimit(request, rates) !== null,
  }
}

function formatSpan({ start, end }: Span): string {
  return `${formatTime(start.toISOString())} to ${formatTime(end.toISOString())}`
}

/** The most guests the taproom takes; null while nobody has set it. */
function guestLimit({ taproom }: BookingRequest, rates: VersionedRates['rates']): number | null {
  const entry = rates.taprooms?.find((limit) => relationshipId(limit.taproom) === taproom)
  return entry?.maxGuests ?? null
}

/** Whether two events at one taproom can't run at the same time. */
function sharesSpace({ space, spillover }: SpacePick, other: BusyTime, spaces: Space[]): boolean {
  const wholeTaproom = space.blocks === 'taproom'
  if (!other.isPrivate) return wholeTaproom || spillover
  const otherSpace = spaces.find(({ name }) => name === other.space)
  if (wholeTaproom || !otherSpace || otherSpace.blocks === 'taproom') return true
  return otherSpace === space && space.blocks === 'space'
}

/** What's on at the same time, with `gapMinutes` kept clear on both sides. */
function findClash(
  booking: Span,
  pick: SpacePick,
  busy: BusyTime[],
  spaces: Space[],
  gapMinutes: number,
): BusyTime | undefined {
  const gap = gapMinutes * MS_PER_MINUTE
  return busy.find(
    (other) =>
      sharesSpace(pick, other, spaces) &&
      booking.start.getTime() < other.end.getTime() + gap &&
      booking.end.getTime() + gap > other.start.getTime(),
  )
}

/** Reasons that hold whichever space the booking gets. */
function requestReasons(
  request: BookingRequest,
  booking: Span,
  { open, now }: BookingCalendar,
  rates: VersionedRates['rates'],
): ReviewReason[] {
  const { minimumNoticeDays } = rates.settings
  const limit = guestLimit(request, rates)
  const reasons: ReviewReason[] = []
  if (limit !== null && request.guests > limit) {
    reasons.push({
      code: 'too-many-guests',
      message: `${request.guests} guests is over the limit of ${limit}.`,
    })
  }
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
  pick: SpacePick,
  busy: BusyTime[],
  rates: VersionedRates['rates'],
): ReviewReason[] {
  const { space, spillover } = pick
  const reasons: ReviewReason[] = []
  if (!space.weekdays.includes(weekdayOf(request.date))) {
    reasons.push({ code: 'weekday', message: `Staff confirm ${space.name} on this day.` })
  }
  if ((space.type === 'buyout' || spillover) && guestLimit(request, rates) === null) {
    reasons.push({
      code: 'no-guest-limit',
      message: 'This taproom has no maximum guest count in Booking Rates yet.',
    })
  }
  const spaces = spacesAt(request.taproom, rates.spaces ?? [])
  const clash = findClash(booking, pick, busy, spaces, rates.settings.gapMinutes)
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

/** When a booking starts and ends; the end is right across a clock change. */
export function spanOf({ date, startTime, hours }: BookingSlot): Span {
  const start = easternInstant(date, startTime)
  return { start, end: new Date(start.getTime() + hours * 60 * MS_PER_MINUTE) }
}

/** Both prices when this booking can be spillover or a buyout; otherwise none. */
export function spaceChoices(request: BookingRequest, versioned: VersionedRates): BookingQuote[] {
  const undecided = { ...request, spillover: null }
  const matches = matchingSpaces(undecided, spanOf(request).end, versioned.rates.spaces ?? [])
  if (!isSpilloverChoice(matches)) return []
  return matches.map((pick) => priceSpace(request, pick, versioned))
}

/** A space's price, and why staff should look before booking it. */
export interface PricedSpace {
  quote: BookingQuote
  reasons: ReviewReason[]
}

/** Every space at the taproom, whatever the guest count, for staff who pick one by hand. */
export function priceEverySpace(
  request: BookingRequest,
  versioned: VersionedRates,
  calendar: BookingCalendar,
): PricedSpace[] {
  const { rates } = versioned
  const booking = spanOf(request)
  const general = requestReasons(request, booking, calendar, rates)
  return spacesAt(request.taproom, rates.spaces ?? [])
    .flatMap((space): SpacePick[] => [
      { space, spillover: false },
      ...(space.spilloverMaxGuests ? [{ space, spillover: true }] : []),
    ])
    .map((pick) => ({
      quote: priceSpace(request, pick, versioned),
      reasons: [...spaceReasons(request, booking, pick, calendar.busy, rates), ...general],
    }))
}

/**
 * What else is on during a booking that is already paid for, private events
 * first, with no gap. A space the rates no longer have counts as the whole taproom.
 */
export function bookingClash(
  booking: BookingSlot & { taproom: string; space: string; spillover: boolean },
  busy: BusyTime[],
  rateSpaces: Space[],
): BusyTime | undefined {
  const spaces = spacesAt(booking.taproom, rateSpaces)
  const space = spaces.find(({ name }) => name === booking.space)
  const pick = { space: space ?? ({ blocks: 'taproom' } as Space), spillover: booking.spillover }
  const privateFirst = [...busy].sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate))
  return findClash(spanOf(booking), pick, privateFirst, spaces, 0)
}

export function quoteBooking(
  request: BookingRequest,
  versioned: VersionedRates,
  calendar: BookingCalendar,
): QuoteResult {
  const { rates } = versioned
  const booking = spanOf(request)
  const general = requestReasons(request, booking, calendar, rates)
  const matches = matchingSpaces(request, booking.end, rates.spaces ?? [])

  if (matches.length === 1) {
    const [pick] = matches
    return {
      quote: priceSpace(request, pick, versioned),
      choices: [],
      reasons: [...spaceReasons(request, booking, pick, calendar.busy, rates), ...general],
    }
  }

  const choices = spaceChoices(request, versioned)
  const names = matches.map(({ space }) => space.name)
  const reasons = [...general]
  if (choices.length > 0) {
    reasons.unshift({
      code: 'space-undecided',
      message: `The customer has not picked between ${names.join(' with spillover and ')}.`,
    })
  } else if (matches.length > 1) {
    const message = `More than one rate matches: ${names.join(', ')}.`
    reasons.unshift({ code: 'several-rates', message })
  } else if (!general.some(({ code }) => code === 'too-many-guests')) {
    reasons.unshift({ code: 'no-rate', message: 'No rate matches this taproom, size and time.' })
  }
  return { quote: null, choices, reasons }
}

/**
 * Booking quotes: the agreed test quotes, both sides of every guest limit,
 * every reason a booking goes to staff, and daylight-saving days. Priced with
 * the rates the seed migration writes.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { BookingRate } from '@/src/payload-types'
import {
  easternInstant,
  quoteBooking,
  type BookingCalendar,
  type BookingRequest,
  type BusyTime,
} from '@/lib/bookings/quote'
import { LAWRENCEVILLE, seededRates, ZELIENOPLE } from '../helpers/booking-rates'

let rates: BookingRate

beforeEach(async () => {
  rates = await seededRates()
})

function request(overrides: Partial<BookingRequest> = {}): BookingRequest {
  return {
    taproom: LAWRENCEVILLE,
    date: '2027-03-06',
    startTime: '17:00',
    hours: 3,
    guests: 60,
    drinks: 'host-tab',
    companyPaid: false,
    ...overrides,
  }
}

function calendar(date: string, busy: BusyTime[] = []): BookingCalendar {
  return {
    now: new Date('2027-01-01T17:00:00Z'),
    open: { start: easternInstant(date, '10:00'), end: easternInstant(date, '23:30') },
    busy,
  }
}

function quote(overrides: Partial<BookingRequest> = {}, busy: BusyTime[] = []) {
  const booking = request(overrides)
  return quoteBooking(booking, { version: 'v1', rates }, calendar(booking.date, busy))
}

const codes = (result: ReturnType<typeof quote>) => result.reasons.map(({ code }) => code)

describe('agreed test quotes', () => {
  it.each([
    ['Lawrenceville', '2027-03-06', '17:00', 3, 60, null, 450_00, null],
    ['Zelienople', '2027-02-07', '12:00', 4, 49, null, 350_00, null],
    ['Zelienople', '2027-02-06', '12:00', 4, 49, null, 500_00, null],
    ['Zelienople', '2027-02-07', '12:00', 4, 50, null, 750_00, 800_00],
    ['Zelienople', '2027-01-27', '17:00', 3, 60, null, 800_00, 1200_00],
    ['Lawrenceville', '2027-03-27', '12:00', 6, 125, null, 2950_00, 2500_00],
    ['Zelienople', '2027-10-02', '16:00', 5, 125, null, 1800_00, 2000_00],
    ['Lawrenceville', '2027-01-10', '12:00', 3, 110, true, 320_00, null],
    ['Lawrenceville', '2027-01-10', '12:00', 3, 110, false, 960_00, 1760_00],
    ['Lawrenceville', '2027-01-10', '12:00', 3, 111, null, 960_00, 1776_00],
    ['Lawrenceville', '2027-03-06', '17:00', 3, 100, true, 450_00, null],
  ])(
    '%s %s %s, %d hrs, %d guests, spillover %s',
    (taproom, date, startTime, hours, guests, spillover, rental, minimum) => {
      rates.taprooms!.forEach((limit) => (limit.maxGuests = 150))
      rates.settings.minimumNoticeDays = 0
      const result = quote({
        taproom: taproom === 'Lawrenceville' ? LAWRENCEVILLE : ZELIENOPLE,
        date,
        startTime,
        hours,
        guests,
        spillover,
      })
      expect(result.reasons).toEqual([])
      expect(result.quote).toMatchObject({ rentalCents: rental, barMinimumCents: minimum })
      expect(result.quote!.lines.reduce((sum, line) => sum + line.cents, 0)).toBe(rental)
    },
  )
})

describe('guest limits', () => {
  it.each([
    [LAWRENCEVILLE, '17:00', 10, 'Lawrenceville table', 0],
    [LAWRENCEVILLE, '17:00', 11, 'Terrazzo Room', 450_00],
    [LAWRENCEVILLE, '17:00', 75, 'Terrazzo Room', 450_00],
    [LAWRENCEVILLE, '17:00', 111, 'Lawrenceville whole taproom', 2500_00],
    [ZELIENOPLE, '17:00', 10, 'Zelienople table', 0],
    [ZELIENOPLE, '17:00', 11, 'Zelienople semi-private space', 350_00],
    [ZELIENOPLE, '17:00', 49, 'Zelienople semi-private space', 350_00],
    [ZELIENOPLE, '17:00', 50, 'Zelienople evening buyout', 1500_00],
    [ZELIENOPLE, '17:00', 150, 'Zelienople evening buyout', 1500_00],
    [ZELIENOPLE, '12:00', 50, 'Zelienople daytime buyout', 750_00],
    [ZELIENOPLE, '12:00', 150, 'Zelienople daytime buyout', 750_00],
  ])('%s at %s with %d guests is %s', (taproom, startTime, guests, space, rental) => {
    const result = quote({ taproom, startTime, guests })
    expect(codes(result)).toEqual(guests === 111 ? ['no-guest-limit'] : [])
    expect(result.quote).toMatchObject({ space, rentalCents: rental })
  })

  it('sends 151 guests at Zelienople to staff without a price', () => {
    const result = quote({ taproom: ZELIENOPLE, guests: 151 })
    expect(codes(result)).toEqual(['too-many-guests'])
    expect(result.quote).toBeNull()
  })

  it('reviews more than 75 guests and turns checkout off while Lawrenceville has no limit', () => {
    expect(codes(quote({ guests: 75 }))).toEqual([])
    expect(quote({ guests: 75 }).quote!.instantCheckout).toBe(false)
    expect(codes(quote({ guests: 100, spillover: true }))).toEqual(['no-guest-limit'])
    rates.taprooms!.find(({ taproom }) => taproom === LAWRENCEVILLE)!.maxGuests = 120
    expect(codes(quote({ guests: 120 }))).toEqual([])
    expect(quote({ guests: 75 }).quote!.instantCheckout).toBe(true)
    const over = quote({ guests: 121 })
    expect(codes(over)).toEqual(['too-many-guests'])
    expect(over.quote!.barMinimumCents).toBe(2420_00)
  })

  it('never charges a free table for extra hours', () => {
    expect(quote({ guests: 8, hours: 5 }).quote!.rentalCents).toBe(0)
  })
})

describe('spillover', () => {
  it('is only a choice against a buyout, so another room is never sold as the whole taproom', () => {
    const terrazzo = rates.spaces!.find(({ name }) => name === 'Terrazzo Room')!
    const buyout = rates.spaces!.find(({ name }) => name === 'Lawrenceville whole taproom')!
    buyout.minGuests = 120
    rates.spaces!.push({ ...terrazzo, name: 'Patio', minGuests: 76, maxGuests: 110 })
    const result = quote({ guests: 100 })
    expect(result).toMatchObject({ quote: null, choices: [] })
    expect(codes(result)).toContain('several-rates')
  })

  beforeEach(() => rates.taprooms!.forEach((limit) => (limit.maxGuests = 150)))

  it.each([76, 110])('shows both prices for %d guests until one is picked', (guests) => {
    const undecided = quote({ guests })
    expect(undecided.quote).toBeNull()
    expect(codes(undecided)).toEqual(['space-undecided'])
    expect(
      undecided.choices.map(({ space, spillover, rentalCents, barMinimumCents }) => [
        space,
        spillover,
        rentalCents,
        barMinimumCents,
      ]),
    ).toEqual([
      ['Terrazzo Room', true, 450_00, null],
      ['Lawrenceville whole taproom', false, 2500_00, Math.max(800_00, guests * 20_00)],
    ])
  })

  it('offers no choice at 75 or 111, whatever was picked before', () => {
    expect(quote({ guests: 75, spillover: false }).quote!.space).toBe('Terrazzo Room')
    expect(quote({ guests: 111, spillover: true }).quote!.space).toBe('Lawrenceville whole taproom')
  })

  it('carries the sentence the customer agrees to, and nothing for other bookings', () => {
    expect(quote({ guests: 100, spillover: true }).quote!.spilloverTerms).toBe(
      "The Terrazzo Room holds 75. I understand some of my guests will be in the open taproom, which stays open to the public, and seating there isn't reserved.",
    )
    expect(quote({ guests: 60 }).quote!.spilloverTerms).toBeNull()
  })

  it('moves with the editable limit', () => {
    rates.spaces!.find(({ name }) => name === 'Terrazzo Room')!.spilloverMaxGuests = 90
    expect(quote({ guests: 91 }).quote!.space).toBe('Lawrenceville whole taproom')
  })
})

describe('rules', () => {
  it('uses the daytime buyout only when the event ends by 4 PM', () => {
    const at = (startTime: string) =>
      quote({ taproom: ZELIENOPLE, startTime, guests: 60 }).quote!.space
    expect(at('13:00')).toBe('Zelienople daytime buyout')
    expect(at('13:30')).toBe('Zelienople evening buyout')
  })

  it('uses the higher of the flat and per-guest bar minimum', () => {
    const minimum = (date: string, guests: number) =>
      quote({ date, guests, spillover: false }).quote!.barMinimumCents
    expect(minimum('2027-03-07', 76)).toBe(1216_00)
    // 76 guests is always over the flat amount, so raise the flat one to see it win.
    rates.spaces!.find((space) => space.type === 'buyout')!.sunThu.minimumFlat = 5000
    expect(minimum('2027-03-07', 76)).toBe(5000_00)
  })

  it('takes Thursday at the Sun-Thu rate and Friday at the Fri-Sat rate', () => {
    expect(quote({ date: '2027-04-01' }).quote!.rentalCents).toBe(400_00)
    expect(quote({ date: '2027-04-02' }).quote!.rentalCents).toBe(450_00)
  })

  it('takes off-peak from the base rental only, January to March, Sun-Thu', () => {
    const march = quote({ date: '2027-03-31', guests: 100, hours: 5, spillover: false })
    expect(march.quote).toMatchObject({ rentalCents: 960_00 + 300_00, barMinimumCents: 1600_00 })
    expect(march.quote!.lines.map(({ label }) => label)).toEqual([
      'Lawrenceville whole taproom, Sun–Thu',
      'Off-peak (-20%)',
      '2 extra hours at $150',
    ])
    expect(quote({ date: '2027-04-01', guests: 120 }).quote!.rentalCents).toBe(1200_00)
  })

  it('applies a bar-minimum adjustment to the minimum only, within its dates and spaces', () => {
    rates.adjustments!.push({
      name: 'Holiday parties',
      amount: 100,
      unit: 'dollar',
      appliesTo: 'bar-minimum',
      startDate: '2027-12-01T12:00:00.000Z',
      endDate: '2027-12-31T12:00:00.000Z',
      spaces: ['Terrazzo Room'],
      active: true,
    })
    expect(quote({ date: '2027-12-31' }).quote).toMatchObject({
      rentalCents: 450_00,
      barMinimumCents: 100_00,
    })
    expect(quote({ date: '2027-11-30' }).quote!.barMinimumCents).toBeNull()
    expect(quote({ date: '2027-12-31', guests: 120 }).quote!.barMinimumCents).toBe(2400_00)
  })

  it('ignores an inactive adjustment and never goes below zero', () => {
    const offPeak = rates.adjustments![0]
    offPeak.active = false
    expect(quote({ date: '2027-03-03' }).quote!.rentalCents).toBe(400_00)
    Object.assign(offPeak, { active: true, amount: -500, unit: 'dollar' })
    expect(quote({ date: '2027-03-03' }).quote!.rentalCents).toBe(0)
  })

  it('names the rate version it used, and a rate edit does not change that quote', () => {
    const before = quote()
    const copy = structuredClone(before)
    rates.spaces!.forEach((space) => (space.friSat.rental = 9999))
    expect(before).toEqual(copy)
    expect(before.quote!.rateVersion).toBe('v1')
  })
})

describe('staff review', () => {
  const busy = (from: string, to: string, event: Partial<BusyTime> = {}): BusyTime => ({
    label: 'Trivia',
    start: easternInstant('2027-03-06', from),
    end: easternInstant('2027-03-06', to),
    isPrivate: true,
    ...event,
  })
  beforeEach(() => rates.taprooms!.forEach((limit) => (limit.maxGuests = 150)))

  it('sends a buyout or spillover on a regular event to staff, but not the Terrazzo Room', () => {
    const trivia = [busy('19:00', '21:00', { isPrivate: false })]
    const buyout = quote({ guests: 120 }, trivia)
    expect(codes(buyout)).toEqual(['date-clash'])
    expect(buyout.reasons[0].message).toContain('Trivia')
    expect(buyout.quote!.rentalCents).toBe(2500_00)
    expect(codes(quote({ guests: 60 }, trivia))).toEqual([])
    expect(codes(quote({ guests: 100, spillover: true }, trivia))).toEqual(['date-clash'])
  })

  it('blocks only what a private event with a known space uses', () => {
    const at = (space: string | null) => [busy('17:00', '20:00', { space })]
    const clashes = (guests: number, space: string | null) =>
      codes(quote({ guests, spillover: true }, at(space))).includes('date-clash')
    // Tables stay free during a Terrazzo event; the room itself and buyouts do not.
    expect(clashes(8, 'Terrazzo Room')).toBe(false)
    expect(clashes(60, 'Terrazzo Room')).toBe(true)
    expect(clashes(100, 'Terrazzo Room')).toBe(true)
    expect(clashes(120, 'Terrazzo Room')).toBe(true)
    // A whole-taproom event, no space, or a name no rate knows blocks everything.
    for (const space of ['Lawrenceville whole taproom', null, 'Terazo room']) {
      expect(clashes(8, space)).toBe(true)
      expect(clashes(100, space)).toBe(true)
    }
  })

  it('treats a private event as taking any space, including the gap around it', () => {
    // 5–8 PM with a 60-minute gap: clear only from 9 PM or until 4 PM.
    expect(codes(quote({}, [busy('20:30', '22:00')]))).toEqual(['date-clash'])
    expect(codes(quote({}, [busy('21:00', '22:00')]))).toEqual([])
    expect(codes(quote({}, [busy('13:00', '16:30')]))).toEqual(['date-clash'])
    expect(codes(quote({}, [busy('13:00', '16:00')]))).toEqual([])
  })

  it('needs the whole event inside open hours', () => {
    expect(codes(quote({ startTime: '20:30' }))).toEqual([])
    expect(codes(quote({ startTime: '21:00' }))).toEqual(['outside-hours'])
    const closed = { ...calendar('2027-03-06'), open: null }
    expect(codes(quoteBooking(request(), { version: 'v1', rates }, closed))).toEqual([
      'outside-hours',
    ])
  })

  it('needs the minimum notice, counted in Pittsburgh days', () => {
    const at = (now: string) =>
      codes(
        quoteBooking(
          request(),
          { version: 'v1', rates },
          { ...calendar('2027-03-06'), now: new Date(now) },
        ),
      )
    // 14 days before Mar 6 is Feb 20; 3 AM UTC on Feb 21 is still Feb 20 in Pittsburgh.
    expect(at('2027-02-21T03:00:00Z')).toEqual([])
    expect(at('2027-02-21T06:00:00Z')).toEqual(['short-notice'])
  })

  it('takes a Friday semi-private at Zelienople without review', () => {
    const friday = quote({ taproom: ZELIENOPLE, date: '2027-03-05', guests: 30 })
    expect(friday).toMatchObject({ reasons: [], quote: { rentalCents: 350_00 } })
  })

  it('reviews a day customers cannot book, company-paid, and undecided drinks on a buyout', () => {
    rates.spaces!.find(({ name }) => name === 'Terrazzo Room')!.weekdays = ['sunday']
    const saturday = quote()
    expect(codes(saturday)).toEqual(['weekday'])
    expect(saturday.quote!.rentalCents).toBe(450_00)
    expect(codes(quote({ guests: 8, companyPaid: true }))).toEqual(['company-paying'])
    expect(codes(quote({ guests: 120, drinks: 'not-sure' }))).toEqual(['drinks-undecided'])
    expect(codes(quote({ guests: 8, drinks: 'not-sure' }))).toEqual([])
  })

  it('gives no price when no rate matches or more than one does', () => {
    const terrazzo = rates.spaces!.find(({ name }) => name === 'Terrazzo Room')!
    rates.spaces!.push({ ...terrazzo, name: 'Patio' })
    expect(quote()).toMatchObject({ quote: null, reasons: [{ code: 'several-rates' }] })
    rates.spaces = rates.spaces!.filter(({ minGuests }) => minGuests !== 11)
    expect(quote()).toMatchObject({ quote: null, reasons: [{ code: 'no-rate' }] })
  })
})

describe('daylight saving', () => {
  // Clocks change at 2 AM on Mar 14 and Nov 7, 2027.
  it.each([
    ['2027-03-13', '22:00:00'],
    ['2027-03-14', '21:00:00'],
    ['2027-11-06', '21:00:00'],
    ['2027-11-07', '22:00:00'],
  ])('5 PM on %s is %s UTC', (date, utc) => {
    expect(easternInstant(date, '17:00').toISOString()).toBe(`${date}T${utc}.000Z`)
  })

  it.each(['2027-03-14', '2027-11-07'])('quotes %s as an ordinary Sunday', (date) => {
    const result = quote({ taproom: ZELIENOPLE, date, startTime: '13:00', guests: 60 })
    expect(result.reasons).toEqual([])
    expect(result.quote!.space).toBe('Zelienople daytime buyout')
  })
})

/**
 * What the quote loader reads from Payload: the newest rate version, Special
 * Hours over weekly hours, private and recurring events, skipped dates, and the
 * caller's identity on every read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import type { BookingRate } from '@/src/payload-types'
import { loadQuote } from '@/lib/bookings/load'
import type { BookingRequest } from '@/lib/bookings/quote'
import { LAWRENCEVILLE, seededRates } from '../helpers/booking-rates'

const DATE = '2027-04-08' // the second Thursday
const day = { open: '2000-01-01T16:00:00.000Z', close: '2000-01-02T03:00:00.000Z' } // 11 AM-10 PM
const clock = (time: string) => `2000-01-01T${time}:00.000-05:00`

const buyout: BookingRequest = {
  taproom: LAWRENCEVILLE,
  date: DATE,
  startTime: '17:00',
  hours: 3,
  guests: 100,
  drinks: 'host-tab',
  companyPaid: false,
  spillover: false,
}
const trivia = {
  id: 'trivia',
  organizer: 'Trivia',
  location: LAWRENCEVILLE,
  visibility: 'public',
  active: true,
  year: 2027,
  day: 'thursday',
  occurrences: ['second'],
  startTime: clock('19:00'),
  endTime: clock('21:00'),
}

let rates: BookingRate
let docs: Record<string, unknown[]>
const reads: { overrideAccess?: boolean }[] = []

const payload = {
  find: async (args: { collection: string; overrideAccess: boolean }) => {
    reads.push(args)
    return { docs: docs[args.collection] ?? [] }
  },
  findByID: async (args: { overrideAccess: boolean }) => {
    reads.push(args)
    return { id: LAWRENCEVILLE, thursday: day }
  },
  findGlobalVersions: async (args: { overrideAccess: boolean }) => {
    reads.push(args)
    return { docs: docs.versions }
  },
} as unknown as Payload

const load = (overrides: Partial<BookingRequest> = {}) =>
  loadQuote(payload, { ...buyout, ...overrides }, { overrideAccess: false })
const codes = async (overrides?: Partial<BookingRequest>) =>
  (await load(overrides)).reasons.map(({ code }) => code)

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T17:00:00Z') })
  rates = await seededRates()
  rates.taprooms!.forEach((limit) => (limit.maxGuests = 150))
  docs = { versions: [{ id: 'version-7', version: rates }] }
  reads.length = 0
})
afterEach(() => vi.useRealTimers())

describe('loadQuote', () => {
  it('prices with the newest saved version and reads everything as the caller', async () => {
    const result = await load()
    expect(result.reasons).toEqual([])
    expect(result.quote).toMatchObject({ rateVersion: 'version-7', rentalCents: 1200_00 })
    expect(reads).toHaveLength(5)
    expect(reads.every(({ overrideAccess }) => overrideAccess === false)).toBe(true)
  })

  it('goes to staff when no rates are saved', async () => {
    docs.versions = []
    expect(await load()).toMatchObject({ quote: null, reasons: [{ code: 'no-rate' }] })
  })

  it('finds a recurring event, unless that date is skipped', async () => {
    docs['recurring-events'] = [trivia]
    expect(await codes()).toEqual(['date-clash'])
    docs['recurring-events'] = [{ ...trivia, excludedDates: [{ date: `${DATE}T12:00:00.000Z` }] }]
    expect(await codes()).toEqual([])
  })

  it('lets a private event block a semi-private booking, all day when it has no times', async () => {
    docs.events = [
      {
        id: 'party',
        organizer: 'Private party',
        location: LAWRENCEVILLE,
        visibility: 'private',
        date: `${DATE}T16:00:00.000Z`,
      },
    ]
    expect(await codes({ guests: 30 })).toEqual(['date-clash'])
    expect(await codes({ guests: 8 })).toEqual(['date-clash'])
    docs.events = [{ ...(docs.events[0] as object), space: 'Terrazzo Room' }]
    expect(await codes({ guests: 30 })).toEqual(['date-clash'])
    expect(await codes({ guests: 8 })).toEqual([])
  })

  it('uses Special Hours over the weekly hours', async () => {
    docs['holiday-hours'] = [{ type: 'closed' }]
    expect(await codes()).toEqual(['outside-hours'])
    docs['holiday-hours'] = [
      { type: 'modified', hours: { open: clock('11:00'), close: clock('19:00') } },
    ]
    expect(await codes()).toEqual(['outside-hours'])
    expect(await codes({ startTime: '16:00' })).toEqual([])
  })
})

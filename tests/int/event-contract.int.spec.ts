/** The rental contract and invoice title, word for word, for both taprooms, a buyout and spillover. */
import { beforeAll, describe, expect, it } from 'vitest'
import { contractTerms, invoiceTitle } from '@/lib/bookings/contract'
import { easternInstant, quoteBooking, type BookingRequest } from '@/lib/bookings/quote'
import type { BookingRate } from '@/src/payload-types'
import { LAWRENCEVILLE, seededRates, ZELIENOPLE } from '../helpers/booking-rates'

let rates: BookingRate
beforeAll(async () => {
  rates = await seededRates()
})

function contract(overrides: Partial<BookingRequest>, outsideFoodApproved = false) {
  const request: BookingRequest = {
    taproom: LAWRENCEVILLE,
    date: '2027-03-06',
    startTime: '17:00',
    hours: 3,
    guests: 60,
    drinks: 'host-tab',
    companyPaid: false,
    ...overrides,
  }
  const calendar = { now: easternInstant('2027-01-02', '12:00'), open: null, busy: [] }
  const quote = quoteBooking(request, { version: 'v1', rates }, calendar).quote!
  const taproomName = request.taproom === LAWRENCEVILLE ? 'Lawrenceville' : 'Zelienople'
  const { rentalCents, barMinimumCents } = quote
  const booking = { ...request, taproomName, quote, rentalCents, barMinimumCents }
  return { title: invoiceTitle(booking), terms: contractTerms({ ...booking, outsideFoodApproved }) }
}

describe('contract', () => {
  it('reads exactly as written for a semi-private booking at Lawrenceville', () => {
    const { title, terms } = contract({})
    expect(title).toBe('Semi-Private Venue Rental - 03/06/2027')
    expect(terms).toBe(`By paying this invoice, you confirm your acceptance of the following terms:

Fees & Payment
Rental fee: $450 (non-refundable, secures your date and space)

Event: Private event, about 60 guests
Venue: Terrazzo Room, Lolev Lawrenceville; Saturday, March 6, 2027, 5pm-8pm
Beverage Minimum: None. Host tab is subject to 7% sales tax and 20% gratuity, added to the bar tab and invoiced after the event.

Cancellation
If you cancel, the rental fee is forfeited.

Use of Space
The space is for the agreed event only. Extra use requires written approval.

Responsibilities
You are responsible for any damage and for removing all decorations, food and equipment after the event.

Food & Alcohol
No outside alcohol or beverages allowed. Outside food only with prior approval.

Indemnity
You agree to hold Lolev Beer harmless for any claims related to your event.`)
  })

  it('names the Zelienople space and its 6% tax', () => {
    const { title, terms } = contract({ taproom: ZELIENOPLE, guests: 30 }, true)
    expect(title).toBe('Semi-Private Zelie Venue Rental - 03/06/2027')
    expect(terms).toContain('Venue: Zelienople semi-private space, Lolev Zelienople; Saturday')
    expect(terms).toContain('Host tab is subject to 6% sales tax')
    expect(terms).toContain('Outside food is approved for this event.')
    expect(terms).not.toContain('prior approval')
  })

  it('gives a buyout its title, the whole taproom and its bar minimum', () => {
    const zelienople = contract({ taproom: ZELIENOPLE, guests: 125 })
    expect(zelienople.title).toBe('Private Buyout Zelienople - 03/06/2027')
    const { title, terms } = contract({ guests: 120 })
    expect(title).toBe('Private Buyout Lawrenceville - 03/06/2027')
    expect(terms).toContain('Venue: Whole taproom, Lolev Lawrenceville;')
    expect(terms).toContain('Beverage Minimum: $2,400. Host tab')
  })

  it('adds the spillover sentence under the bar minimum, with the semi-private title', () => {
    const { title, terms } = contract({ guests: 100, spillover: true })
    expect(title).toBe('Semi-Private Venue Rental - 03/06/2027')
    expect(terms).toContain(
      "after the event.\nThe Terrazzo Room holds 75. I understand some of my guests will be in the open taproom, which stays open to the public, and seating there isn't reserved.\n\nCancellation",
    )
  })

  it('ends at the right clock time across a clock change', () => {
    // Clocks jump from 2 to 3 AM on March 14, 2027.
    expect(contract({ date: '2027-03-13', startTime: '22:00', hours: 6 }).terms).toContain(
      'Saturday, March 13, 2027, 10pm-5am',
    )
  })
})

/**
 * The invoice title and the rental contract. The contract is the invoice's
 * description, and what customers will agree to at checkout. The wording is the
 * owner's; change it only when they do.
 */
import type { BookingQuote, BookingSlot } from './quote'
import { spanOf } from './quote'
import { formatCents, formatDate, formatTime } from '@/lib/utils/formatters'

export interface ContractBooking extends BookingSlot {
  /** "Lawrenceville", without the brand. */
  taproomName: string
  guests: number
  quote: Pick<
    BookingQuote,
    'space' | 'spaceType' | 'spillover' | 'spilloverTerms' | 'tabTaxPercent'
  >
  rentalCents: number
  /** Null for none. */
  barMinimumCents: number | null
  outsideFoodApproved: boolean
}

/** "Lawrenceville", not "Lolev Lawrenceville". */
export function taproomShortName(name: string): string {
  return name.replace(/^Lolev\s+/, '')
}

export function invoiceTitle({
  quote,
  taproomName,
  date,
}: Pick<ContractBooking, 'quote' | 'taproomName' | 'date'>): string {
  const [year, month, day] = date.split('-')
  const shortDate = `${month}/${day}/${year}`
  if (quote.spaceType === 'buyout') return `Private Buyout ${taproomName} - ${shortDate}`
  const kind = taproomName === 'Zelienople' ? 'Semi-Private Zelie' : 'Semi-Private'
  return `${kind} Venue Rental - ${shortDate}`
}

/** The line the terms must keep, so the contract and the charge can't disagree. */
export function rentalFeeLine(rentalCents: number): string {
  return `Rental fee: ${formatCents(rentalCents)} (non-refundable, secures your date and space)`
}

export function contractTerms(booking: ContractBooking): string {
  const { quote, taproomName, guests, barMinimumCents } = booking
  const { start, end } = spanOf(booking)
  const space = quote.spaceType === 'buyout' ? 'Whole taproom' : quote.space
  const when = `${formatDate(booking.date, 'full')}, ${formatTime(start.toISOString())}-${formatTime(end.toISOString())}`
  const minimum = barMinimumCents ? formatCents(barMinimumCents) : 'None'
  const food = booking.outsideFoodApproved
    ? 'Outside food is approved for this event.'
    : 'Outside food only with prior approval.'

  return `By paying this invoice, you confirm your acceptance of the following terms:

Fees & Payment
${rentalFeeLine(booking.rentalCents)}

Event: Private event, about ${guests} guests
Venue: ${space}, Lolev ${taproomName}; ${when}
Beverage Minimum: ${minimum}. Host tab is subject to ${quote.tabTaxPercent}% sales tax and 20% gratuity, added to the bar tab and invoiced after the event.
${quote.spilloverTerms ? `${quote.spilloverTerms}\n` : ''}
Cancellation
If you cancel, the rental fee is forfeited.

Use of Space
The space is for the agreed event only. Extra use requires written approval.

Responsibilities
You are responsible for any damage and for removing all decorations, food and equipment after the event.

Food & Alcohol
No outside alcohol or beverages allowed. ${food}

Indemnity
You agree to hold Lolev Beer harmless for any claims related to your event.`
}

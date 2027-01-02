/**
 * Works out a rental invoice before it is sent: reads the inquiry or event as
 * the event manager, prices every space, and checks what they typed. Nothing
 * here writes. The browser's numbers are only ever compared with ours.
 */
import type { Payload } from 'payload'
import type { Event, EventInquiry, EventInvoice, User } from '@/src/payload-types'
import { relationshipId } from '@/src/utils/relationship-id'
import { isValidEmail } from '@/lib/public-forms/fields'
import { clockFromStoredTime, EST_TIMEZONE, getDateEST, getTodayEST } from '@/lib/utils/date'
import { addDays } from '@/lib/utils/schedule-heatmap'
import { contractTerms, invoiceTitle, rentalFeeLine, taproomShortName } from './contract'
import { OPEN_INVOICE_STATUSES } from './invoice-status'
import { loadCalendar, loadRates, type Identity } from './load'
import {
  priceEverySpace,
  quoteBooking,
  type BookingRequest,
  type PricedSpace,
  type VersionedRates,
} from './quote'

const DUE_DAYS = 5
const MAX_TERMS = 10_000
const MAX_CENTS = 100_000_00

export interface InvoiceSource {
  collection: 'event-inquiries' | 'events'
  id: string
}

export interface InvoiceDraft {
  recipientName: string
  recipientEmail: string
  company: string
  phone: string
  taproomName: string
  request: BookingRequest
  /** Every space at the taproom, priced for this booking. */
  spaces: PricedSpace[]
  /** The one the quote or event points to; null when staff must pick. */
  picked: PricedSpace | null
  inquiryId?: string
  eventId?: string
}

/** What the manager fills in. Everything in it is checked again on the server. */
export interface InvoiceInput {
  recipientName: string
  recipientEmail: string
  company: string
  space: string
  spillover: boolean
  rentalCents: number
  /** Null for none. */
  barMinimumCents: number | null
  reason: string
  outsideFoodApproved: boolean
}

/** A problem to show the manager as it is. */
export class InvoiceInputError extends Error {}

type SourceBooking = Pick<
  InvoiceDraft,
  'recipientName' | 'recipientEmail' | 'company' | 'phone' | 'request' | 'inquiryId' | 'eventId'
>

function readInquiry(inquiry: EventInquiry): SourceBooking {
  const { startTime, duration, arrangement } = inquiry
  if (!startTime || !duration || duration === '5h+') {
    throw new InvoiceInputError('Fill in the start time and an exact length, save, then try again.')
  }
  return {
    recipientName: inquiry.name,
    recipientEmail: inquiry.email,
    company: inquiry.companyName ?? '',
    phone: inquiry.phone ?? '',
    inquiryId: inquiry.id,
    eventId: inquiry.event ? relationshipId(inquiry.event) : undefined,
    request: {
      taproom: relationshipId(inquiry.taproom),
      date: getDateEST(new Date(inquiry.preferredDate)),
      startTime,
      hours: Number.parseInt(duration, 10),
      guests: inquiry.headcount,
      drinks: inquiry.drinks ?? 'not-sure',
      companyPaid: inquiry.companyPaid === 'yes',
      spillover: arrangement ? arrangement === 'spillover' : null,
    },
  }
}

function readEvent(event: Event): SourceBooking {
  const { attendees } = event
  const startTime = clockFromStoredTime(event.startTime, EST_TIMEZONE)
  const endTime = clockFromStoredTime(event.endTime, EST_TIMEZONE)
  if (event.visibility !== 'private') {
    throw new InvoiceInputError('Only private events can be invoiced.')
  }
  if (!startTime || !endTime || !attendees) {
    throw new InvoiceInputError(
      'Fill in the start time, end time and expected attendees, save, then try again.',
    )
  }
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
  const length = minutes(endTime) - minutes(startTime)
  return {
    recipientName: event.pointOfContact ?? '',
    recipientEmail: event.email ?? '',
    company: '',
    phone: event.phone ?? '',
    eventId: event.id,
    request: {
      taproom: relationshipId(event.location),
      date: getDateEST(new Date(event.date)),
      startTime,
      // An end at or before the start is after midnight.
      hours: (length > 0 ? length : length + 24 * 60) / 60,
      guests: attendees,
      drinks: 'not-sure',
      companyPaid: false,
      // Unticked doesn't mean a buyout: without a space, staff pick one.
      spillover: event.spillover || null,
    },
  }
}

/** An inquiry keeps the rates it was quoted with for `quoteDays`; after that, today's rates. */
async function ratesFor(
  payload: Payload,
  inquiry: EventInquiry | undefined,
  as: Identity,
): Promise<VersionedRates> {
  const newest = await loadRates(payload, as)
  if (!newest) throw new InvoiceInputError('Save the Booking Rates first.')
  const saved = inquiry?.quote as { quote?: unknown; choices?: unknown[] } | null | undefined
  const quote = (saved?.quote ?? saved?.choices?.[0]) as { rateVersion?: string } | undefined
  if (!inquiry || !quote?.rateVersion) return newest
  const lastDay = addDays(getDateEST(new Date(inquiry.createdAt)), newest.rates.settings.quoteDays)
  if (getTodayEST() > lastDay) return newest
  return (await loadRates(payload, as, quote.rateVersion)) ?? newest
}

const isSpace =
  (space: string | null | undefined, spillover: boolean) =>
  ({ quote }: PricedSpace) =>
    quote.space === space && quote.spillover === spillover

/** The inquiry staff linked to an event, newest first when there are several. */
async function findInquiryOf(
  payload: Payload,
  user: User,
  eventId: string,
): Promise<string | undefined> {
  const { docs } = await payload.find({
    collection: 'event-inquiries',
    where: { event: { equals: eventId } },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: false,
    user,
  })
  return docs[0]?.id
}

export async function loadInvoiceDraft(
  payload: Payload,
  user: User,
  { collection, id }: InvoiceSource,
): Promise<InvoiceDraft> {
  const as = { overrideAccess: false, user }
  let inquiry: EventInquiry | undefined
  let event: Event | undefined
  if (collection === 'events') {
    event = await payload.findByID({ collection, id, depth: 0, overrideAccess: false, user })
  } else {
    inquiry = await payload.findByID({
      collection: 'event-inquiries',
      id,
      depth: 0,
      overrideAccess: false,
      user,
    })
  }
  const source = inquiry
    ? readInquiry(inquiry)
    : { ...readEvent(event!), inquiryId: await findInquiryOf(payload, user, id) }
  const { request, eventId } = source

  const [rates, calendar, location] = await Promise.all([
    ratesFor(payload, inquiry, as),
    loadCalendar(payload, request, as, eventId ? [eventId] : []),
    payload.findByID({
      collection: 'locations',
      id: request.taproom,
      depth: 0,
      overrideAccess: false,
      user,
    }),
  ])
  const spaces = priceEverySpace(request, rates, calendar)
  const { quote } = quoteBooking(request, rates, calendar)
  const picked =
    spaces.find(isSpace(event?.space, Boolean(event?.spillover))) ??
    spaces.find(isSpace(quote?.space, Boolean(quote?.spillover))) ??
    null
  return { ...source, taproomName: taproomShortName(location.name), spaces, picked }
}

/** Every invoice for a booking, newest first, whether it was sent from the inquiry or the event. */
export async function findBookingInvoices(
  payload: Payload,
  user: User,
  { inquiryId, eventId }: Pick<InvoiceDraft, 'inquiryId' | 'eventId'>,
): Promise<EventInvoice[]> {
  const { docs } = await payload.find({
    collection: 'event-invoices',
    where: {
      or: [
        ...(inquiryId ? [{ inquiry: { equals: inquiryId } }] : []),
        ...(eventId ? [{ event: { equals: eventId } }] : []),
      ],
    },
    sort: '-createdAt',
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  return docs
}

/** The same, for the page the manager has open. */
export async function findInvoicesOn(
  payload: Payload,
  user: User,
  { collection, id }: InvoiceSource,
): Promise<EventInvoice[]> {
  if (collection === 'events') {
    const inquiryId = await findInquiryOf(payload, user, id)
    return findBookingInvoices(payload, user, { eventId: id, inquiryId })
  }
  const { docs } = await payload.find({
    collection,
    where: { id: { equals: id } },
    trash: true,
    limit: 1,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const event = docs[0]?.event
  return findBookingInvoices(payload, user, {
    inquiryId: id,
    eventId: event ? relationshipId(event) : undefined,
  })
}

/** Waiting for payment, or paid: a second invoice would bill the customer twice. */
export const isLiveInvoice = ({ status }: EventInvoice): boolean =>
  status === 'PAID' || OPEN_INVOICE_STATUSES.includes(status)

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

const isCents = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= MAX_CENTS

/** Why this needs a written reason, or null when it doesn't. */
function reasonNeeded(
  { picked }: InvoiceDraft,
  listed: PricedSpace,
  rentalCents: number,
  barMinimumCents: number | null,
): string | null {
  const { quote, reasons } = listed
  if (rentalCents !== quote.rentalCents || barMinimumCents !== quote.barMinimumCents) {
    return 'Say why the price or bar minimum is different from the quote.'
  }
  if (picked && picked !== listed) return 'Say why the space is different from the quote.'
  const problem = reasons.find(({ code }) => code === 'short-notice' || code === 'date-clash')
  return problem ? `Say why this booking is OK: ${problem.message}` : null
}

export interface CheckedInvoice {
  recipientName: string
  recipientEmail: string
  company: string
  reason: string
  listed: PricedSpace
  rentalCents: number
  barMinimumCents: number | null
  title: string
  terms: string
  dueDate: string
}

/** Check the manager's input against our own prices and write the contract. Throws InvoiceInputError. */
export function checkInvoice(draft: InvoiceDraft, input: InvoiceInput): CheckedInvoice {
  const recipientName = text(input.recipientName, 200)
  const recipientEmail = text(input.recipientEmail, 200).toLowerCase()
  const reason = text(input.reason, 500)
  const { rentalCents } = input
  if (recipientName.length < 2) throw new InvoiceInputError('Enter who the invoice is for.')
  if (!isValidEmail(recipientEmail)) throw new InvoiceInputError('Enter a valid email.')

  const listed = draft.spaces.find(isSpace(input.space, input.spillover === true))
  if (!listed) throw new InvoiceInputError('Pick a space.')
  if (!isCents(rentalCents) || rentalCents === 0) {
    throw new InvoiceInputError('Enter a rental price above $0.')
  }
  if (input.barMinimumCents !== null && !isCents(input.barMinimumCents)) {
    throw new InvoiceInputError('Enter a bar minimum, or leave it blank for none.')
  }
  const barMinimumCents = input.barMinimumCents || null
  const needed = reasonNeeded(draft, listed, rentalCents, barMinimumCents)
  if (needed && !reason) throw new InvoiceInputError(needed)

  const { taproomName, request } = draft
  const { quote } = listed
  return {
    recipientName,
    recipientEmail,
    company: text(input.company, 200),
    reason,
    listed,
    rentalCents,
    barMinimumCents,
    title: invoiceTitle({ quote, taproomName, date: request.date }),
    terms: contractTerms({
      ...request,
      taproomName,
      quote,
      rentalCents,
      barMinimumCents,
      outsideFoodApproved: input.outsideFoodApproved === true,
    }),
    dueDate: addDays(getTodayEST(), DUE_DAYS),
  }
}

/** The inquiry or event may have been saved with a new date, time or size since the preview. */
export function checkUnchanged(checked: CheckedInvoice, previewedTerms: unknown): void {
  if (checked.terms !== previewedTerms) {
    throw new InvoiceInputError(
      'The booking or its price changed after this preview. Cancel and start again.',
    )
  }
}

/** The manager's edited terms, which must still name the fee being charged. */
export function checkTerms(terms: unknown, rentalCents: number): string {
  if (typeof terms !== 'string' || terms.length > MAX_TERMS) {
    throw new InvoiceInputError('The terms are too long.')
  }
  if (!terms.split('\n').includes(rentalFeeLine(rentalCents))) {
    throw new InvoiceInputError(
      `The terms must keep this line: "${rentalFeeLine(rentalCents)}". To charge a different price, go back and change it there.`,
    )
  }
  return terms
}

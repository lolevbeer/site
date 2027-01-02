/**
 * Turns a fully paid invoice into a booking: marks the inquiry Booked and makes
 * one private Event, unless one is already linked. System code, run from
 * Square's webhook and the daily check, which have no signed-in user.
 */
import type { Payload } from 'payload'
import type { Event, EventInquiry, EventInvoice } from '@/src/payload-types'
import { relationshipId } from '@/src/utils/relationship-id'
import {
  EST_TIMEZONE,
  clockFromStoredTime,
  getDateEST,
  storedTimeFromClock,
  toESTDate,
} from '@/lib/utils/date'
import { formatCents, formatDate } from '@/lib/utils/formatters'
import { loadCalendar, loadRates } from './load'
import { bookingClash, spanOf } from './quote'

const SYSTEM = { overrideAccess: true }

/**
 * The event staff linked to the invoice or its inquiry. One in the trash doesn't
 * count, and one on the invoiced date comes first.
 */
async function findLinkedEvent(
  payload: Payload,
  invoice: EventInvoice,
  inquiry: EventInquiry | undefined,
): Promise<Event | undefined> {
  const ids = [invoice.event, inquiry?.event].filter((event) => event != null).map(relationshipId)
  if (ids.length === 0) return undefined
  const { docs } = await payload.find({
    collection: 'events',
    where: { id: { in: ids } },
    depth: 0,
    overrideAccess: true,
  })
  return docs.find((event) => eventDate(event) === invoice.booking.date) ?? docs[0]
}

const eventDate = (event: Event) => getDateEST(new Date(event.date))

/** The event this invoice already made, even one staff have since put in the trash. */
async function findInvoiceEvent(payload: Payload, invoiceId: string): Promise<Event | undefined> {
  const { docs } = await payload.find({
    collection: 'events',
    where: { invoiceKey: { equals: invoiceId } },
    trash: true,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]
}

/** The invoice's inquiry, even one in the trash; undefined when it was made from an event. */
async function findInquiry(
  payload: Payload,
  { inquiry }: EventInvoice,
): Promise<EventInquiry | undefined> {
  if (!inquiry) return undefined
  const { docs } = await payload.find({
    collection: 'event-inquiries',
    where: { id: { equals: relationshipId(inquiry) } },
    trash: true,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]
}

async function createEvent(payload: Payload, invoice: EventInvoice): Promise<Event> {
  const { booking } = invoice
  const end = clockFromStoredTime(spanOf(booking).end.toISOString(), EST_TIMEZONE)
  const minimum = invoice.barMinimumCents ? formatCents(invoice.barMinimumCents) : 'none'
  try {
    return await payload.create({
      collection: 'events',
      depth: 0,
      overrideAccess: true,
      data: {
        organizer: invoice.company || invoice.recipientName,
        visibility: 'private',
        location: relationshipId(booking.taproom),
        space: booking.space,
        spillover: booking.spillover,
        date: toESTDate(booking.date).toISOString(),
        startTime: storedTimeFromClock(booking.startTime, EST_TIMEZONE),
        endTime: storedTimeFromClock(end, EST_TIMEZONE),
        attendees: booking.guests,
        pointOfContact: invoice.recipientName,
        email: invoice.recipientEmail,
        phone: booking.phone,
        otherInfo: `Rental paid: ${formatCents(invoice.amountCents)}, invoice ${invoice.invoiceNumber}. Bar minimum: ${minimum}.`,
        invoiceKey: invoice.id,
      },
    })
  } catch (error) {
    // Two webhooks at once: invoiceKey is unique, so the other one made it.
    const made = await findInvoiceEvent(payload, invoice.id)
    if (made) return made
    throw error
  }
}

/**
 * Returns what staff need to look at, or null. A clash with another private
 * event leaves the booking unmade, and the daily check tries again until the
 * date passes. A clash with a public event is booked and flagged, and so is a
 * linked event on another date. A sandbox payment books nothing.
 */
// ponytail: two invoices for one slot paid in the same second could both book; PR 2's holds close that.
export async function bookPaidInvoice(
  payload: Payload,
  invoice: EventInvoice,
): Promise<string | null> {
  if (invoice.bookedAt) return invoice.flag ?? null
  if (invoice.environment === 'sandbox') {
    return 'Test payment in the Square sandbox, so nothing was booked. A real one books the event.'
  }

  const inquiry = await findInquiry(payload, invoice)
  const existing =
    (await findLinkedEvent(payload, invoice, inquiry)) ??
    (await findInvoiceEvent(payload, invoice.id))

  const booking = {
    ...invoice.booking,
    taproom: relationshipId(invoice.booking.taproom),
    spillover: Boolean(invoice.booking.spillover),
  }
  const [rates, calendar] = await Promise.all([
    loadRates(payload, SYSTEM),
    loadCalendar(payload, booking, SYSTEM, [invoice.id, ...(existing ? [existing.id] : [])]),
  ])
  const clash = bookingClash(booking, calendar.busy, rates?.rates.spaces ?? [])
  if (clash?.isPrivate && !existing) {
    return `Paid, but not booked: it overlaps the private event "${clash.label}". Move one of them, or refund this.`
  }

  const event = existing ?? (await createEvent(payload, invoice))
  if (inquiry) {
    await payload.update({
      collection: 'event-inquiries',
      id: inquiry.id,
      trash: true,
      data: { status: 'booked', event: event.id },
      depth: 0,
      overrideAccess: true,
    })
  }
  await payload.db.updateOne({
    collection: 'event-invoices',
    id: invoice.id,
    data: { event: event.id, bookedAt: new Date().toISOString() },
  })

  const problems: string[] = []
  if (eventDate(event) !== booking.date) {
    const invoiced = formatDate(booking.date, 'full')
    const actual = formatDate(eventDate(event), 'full')
    problems.push(`Paid for ${invoiced}, but the linked event is on ${actual}. Fix the event.`)
  }
  if (clash) problems.push(`Booked, but it overlaps "${clash.label}".`)
  return problems.join(' ') || null
}

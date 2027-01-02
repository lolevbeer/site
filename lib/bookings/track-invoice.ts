/**
 * Keeps our copy of a Square invoice true. Every webhook, send and daily check
 * ends here: fetch the invoice, save what Square says, book it when it is paid,
 * and tell staff once. System code: a webhook has no signed-in user.
 *
 * Webhooks arrive twice, together and out of order, so each write names the
 * state it expects (`updateInvoiceWhere`) and loses quietly when it is late.
 */
import type { Payload, Where } from 'payload'
import type { EventInvoice } from '@/src/payload-types'
import { sendPlainTextEmails } from '@/lib/email/send'
import { EVENTS_EMAIL } from '@/lib/events/inquiry'
import { eventInquirySlackChannel } from '@/lib/events/inquiry-slack'
import { escapeMrkdwn, slackPlainText } from '@/lib/slack/mrkdwn'
import { notifyCollectionOnSlack } from '@/lib/slack/notify'
import { getInvoice, type SquareConfig, type SquareInvoice } from '@/lib/square/client'
import { formatCents } from '@/lib/utils/formatters'
import { getBaseUrl } from '@/lib/utils/get-base-url'
import { relationshipId } from '@/src/utils/relationship-id'
import { bookPaidInvoice } from './book-event'
import { invoiceStatusLabel, type InvoiceStatus } from './invoice-status'

/** What staff must sort out by hand for each of these; the event and inquiry stay as they are. */
const STATUS_FLAGS: Partial<Record<InvoiceStatus, string>> = {
  CANCELED: 'Canceled in Square. The event and inquiry were not changed.',
  PARTIALLY_REFUNDED: 'Partly refunded in Square. The event and inquiry were not changed.',
  REFUNDED: 'Refunded in Square. The event and inquiry were not changed.',
  DELETED: 'Deleted in Square. The event and inquiry were not changed.',
  FAILED: 'The invoice failed in Square. Open it there to see why.',
}

export const findInvoice = (payload: Payload, id: string): Promise<EventInvoice> =>
  payload.findByID({ collection: 'event-invoices', id, depth: 0, overrideAccess: true })

/** One atomic write, made only while `where` still holds. True when it was made. */
export async function updateInvoiceWhere(
  payload: Payload,
  id: string,
  where: Where,
  data: Partial<EventInvoice>,
): Promise<boolean> {
  const saved = await payload.db.updateOne({
    collection: 'event-invoices',
    where: { and: [{ id: { equals: id } }, where] },
    data,
  })
  return Boolean(saved)
}

/** Fetch the invoice from Square and act on what it says. */
export async function trackInvoice(
  payload: Payload,
  config: SquareConfig,
  { id, squareInvoiceId }: Pick<EventInvoice, 'id' | 'squareInvoiceId'>,
): Promise<void> {
  if (!squareInvoiceId) return
  await recordSquareInvoice(payload, id, await getInvoice(config, squareInvoiceId))
}

/** `square` is null when Square no longer has the invoice. */
export async function recordSquareInvoice(
  payload: Payload,
  id: string,
  square: SquareInvoice | null,
): Promise<void> {
  // A draft is one we are still sending, or failed to. Our own status says which.
  if (square?.status === 'DRAFT') return
  if (square) await saveSquareState(payload, id, square)
  else await updateInvoiceWhere(payload, id, {}, { status: 'DELETED' })

  // Read back: a newer answer may have been saved while this one was on its way.
  const invoice = await findInvoice(payload, id)
  const flag =
    invoice.status === 'PAID'
      ? await bookPaidInvoice(payload, invoice)
      : (STATUS_FLAGS[invoice.status] ?? null)
  if (flag !== (invoice.flag ?? null)) await updateInvoiceWhere(payload, id, {}, { flag })

  await showStatusOnInquiry(payload, invoice)
  await tellStaff(payload, { ...invoice, flag })
}

async function saveSquareState(payload: Payload, id: string, square: SquareInvoice): Promise<void> {
  const isNewest: Where = {
    or: [
      { squareVersion: { exists: false } },
      { squareVersion: { less_than_equal: square.version } },
    ],
  }
  const paidCents = (square.payment_requests ?? []).reduce(
    (sum, request) => sum + (request.total_completed_amount_money?.amount ?? 0),
    0,
  )
  const saved = await updateInvoiceWhere(payload, id, isNewest, {
    status: square.status as InvoiceStatus,
    squareVersion: square.version,
    invoiceNumber: square.invoice_number,
    publicUrl: square.public_url,
    paidCents,
    sendError: null,
  })
  if (saved && square.status === 'PAID') {
    const paidAt = square.updated_at ?? new Date().toISOString()
    await updateInvoiceWhere(payload, id, { paidAt: { exists: false } }, { paidAt })
  }
  const isFirst = await updateInvoiceWhere(
    payload,
    id,
    { sentAt: { exists: false } },
    { sentAt: new Date().toISOString() },
  )
  if (isFirst) await emailCopy(payload, await findInvoice(payload, id))
}

/** Square can't Cc an invoice, so events@ gets its own copy. */
async function emailCopy(payload: Payload, invoice: EventInvoice): Promise<void> {
  const text = [
    `To: ${invoice.recipientName} <${invoice.recipientEmail}>`,
    `Amount: ${formatCents(invoice.amountCents)}, due ${invoice.dueDate}`,
    `Payment page: ${invoice.publicUrl ?? 'not ready yet'}`,
    `In the admin: ${invoiceAdminUrl(invoice.id)}`,
    '',
    invoice.terms,
  ].join('\n')
  await sendPlainTextEmails(
    payload,
    [
      {
        to: EVENTS_EMAIL,
        replyTo: invoice.recipientEmail,
        subject: `Invoice sent: ${invoice.title}`,
        text,
      },
    ],
    'Event invoice copy failed',
  )
}

/** The inquiry shows its newest real invoice, so an old canceled one can't hide a paid one. */
export async function showStatusOnInquiry(
  payload: Payload,
  { inquiry }: EventInvoice,
): Promise<void> {
  if (!inquiry) return
  const inquiryId = relationshipId(inquiry)
  const { docs } = await payload.find({
    collection: 'event-invoices',
    where: { inquiry: { equals: inquiryId }, environment: { equals: 'production' } },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (!docs[0]) return
  await payload.db.updateOne({
    collection: 'event-inquiries',
    where: { id: { equals: inquiryId } },
    data: { invoiceStatus: docs[0].status },
  })
}

const invoiceAdminUrl = (id: string) => `${getBaseUrl()}/admin/collections/event-invoices/${id}`

/** Slack and email, once for each status and flag. An invoice that is only waiting stays quiet. */
async function tellStaff(payload: Payload, invoice: EventInvoice): Promise<void> {
  const { id, status, flag } = invoice
  const hasPayment = status === 'PAID' || status === 'PARTIALLY_PAID'
  if (!hasPayment && !flag) return
  const notified = `${status}: ${flag ?? ''}`
  const isNews: Where = {
    or: [{ notified: { exists: false } }, { notified: { not_equals: notified } }],
  }
  if (!(await updateInvoiceWhere(payload, id, isNews, { notified }))) return

  const headline = `${invoiceStatusLabel(status)}: ${invoice.title}`
  const amount = formatCents(invoice.amountCents)
  const paid = status === 'PARTIALLY_PAID' ? `${formatCents(invoice.paidCents ?? 0)} of ` : ''
  const lines = [
    `${invoice.recipientName}, ${paid}${amount}, invoice ${invoice.invoiceNumber ?? 'unknown'}`,
    ...(flag ? [`Needs attention: ${flag}`] : []),
    invoiceAdminUrl(id),
  ]
  await Promise.all([
    notifyCollectionOnSlack(payload, {
      collection: 'event-invoices',
      id,
      channel: eventInquirySlackChannel(),
      message: {
        text: escapeMrkdwn(headline),
        blocks: [
          { type: 'header', text: { type: 'plain_text', text: slackPlainText(headline, 140) } },
          { type: 'section', text: { type: 'plain_text', text: lines.join('\n') } },
        ],
      },
      failLog: 'Event invoice Slack ping failed',
    }),
    sendPlainTextEmails(
      payload,
      [
        {
          to: EVENTS_EMAIL,
          replyTo: invoice.recipientEmail,
          subject: headline,
          text: lines.join('\n'),
        },
      ],
      'Event invoice email failed',
    ),
  ])
}

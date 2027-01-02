/**
 * Sends a saved invoice through Square: customer, order, draft, publish. The
 * row, with its `sendKey`, is saved before the first call and never changes, and
 * every call carries a key made from it. So a double click, a timeout or a retry
 * repeats the same invoice instead of sending another. System code: event
 * managers can't write invoice rows, so the action checks their role first.
 */
import type { Payload, RequiredDataFromCollectionSlug } from 'payload'
import type { EventInvoice } from '@/src/payload-types'
import {
  createDraftInvoice,
  createRentalOrder,
  findOrCreateCustomer,
  getInvoice,
  publishInvoice,
  SquareError,
  type SquareConfig,
  type SquareInvoice,
} from '@/lib/square/client'
import { logger } from '@/lib/utils/logger'
import { InvoiceInputError } from './invoice-draft'
import {
  findInvoice,
  recordSquareInvoice,
  showStatusOnInquiry,
  updateInvoiceWhere,
} from './track-invoice'

export type NewInvoice = Omit<RequiredDataFromCollectionSlug<'event-invoices'>, 'status'>

export async function findInvoiceBySendKey(
  payload: Payload,
  sendKey: string,
): Promise<EventInvoice | undefined> {
  const { docs } = await payload.find({
    collection: 'event-invoices',
    where: { sendKey: { equals: sendKey } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]
}

const SENT_AS_TYPED = ['recipientName', 'recipientEmail', 'company', 'terms'] as const

/**
 * Save the invoice, or return the one this same press of "Send invoice" already
 * saved. After a failed send the manager may have changed something; that is a
 * different invoice, so it is refused. The terms name the price, date and space.
 */
export async function saveNewInvoice(payload: Payload, data: NewInvoice): Promise<EventInvoice> {
  try {
    return await payload.create({
      collection: 'event-invoices',
      data: { ...data, status: 'SENDING' },
      depth: 0,
      overrideAccess: true,
    })
  } catch (error) {
    // sendKey is unique, so the second click of a double click lands here.
    const saved = await findInvoiceBySendKey(payload, data.sendKey)
    if (!saved) throw error
    if (SENT_AS_TYPED.some((field) => (saved[field] ?? '') !== (data[field] ?? ''))) {
      throw new InvoiceInputError(
        'An earlier press of "Send invoice" already saved this with different details. Cancel, and check that one before sending another.',
      )
    }
    return saved
  }
}

/**
 * Send it, or carry on where an earlier try stopped. Returns the row as it ends
 * up: SEND_FAILED when Square refused it, still SENDING when Square did not
 * answer and it can be tried again.
 */
export async function sendInvoice(
  payload: Payload,
  config: SquareConfig,
  invoice: EventInvoice,
): Promise<EventInvoice> {
  const { id } = invoice
  if (invoice.status === 'SENDING') {
    try {
      const draft = await findOrCreateDraft(payload, config, invoice)
      const sent =
        draft.status === 'DRAFT'
          ? await publishInvoice(config, draft, `${invoice.sendKey}:publish`)
          : draft
      await recordSquareInvoice(payload, id, sent)
    } catch (error) {
      logger.error('Event invoice send failed', error)
      const refused = error instanceof SquareError && error.refused
      await updateInvoiceWhere(
        payload,
        id,
        { status: { equals: 'SENDING' } },
        {
          status: refused ? 'SEND_FAILED' : 'SENDING',
          sendError: error instanceof SquareError ? error.message : 'Something went wrong.',
        },
      )
    }
  }
  const saved = await findInvoice(payload, id)
  await showStatusOnInquiry(payload, saved)
  return saved
}

async function findOrCreateDraft(
  payload: Payload,
  config: SquareConfig,
  invoice: EventInvoice,
): Promise<SquareInvoice> {
  const { id, sendKey, squareInvoiceId } = invoice
  if (squareInvoiceId) {
    const draft = await getInvoice(config, squareInvoiceId)
    if (!draft) throw new SquareError('The draft was deleted in Square.', true)
    return draft
  }

  // Saved before the order: a retry must send Square the same customer, or it rejects the key.
  const customerId =
    invoice.squareCustomerId ??
    (await findOrCreateCustomer(
      config,
      {
        email: invoice.recipientEmail,
        name: invoice.recipientName,
        company: invoice.company,
      },
      `${sendKey}:customer`,
    ))
  await updateInvoiceWhere(payload, id, {}, { squareCustomerId: customerId })

  const { amountCents, title, terms, dueDate } = invoice
  const orderId = await createRentalOrder(config, { customerId, amountCents }, `${sendKey}:order`)
  const draft = await createDraftInvoice(
    config,
    { customerId, orderId, title, description: terms, dueDate },
    `${sendKey}:invoice`,
  )
  await updateInvoiceWhere(payload, id, {}, { squareOrderId: orderId, squareInvoiceId: draft.id })
  return draft
}

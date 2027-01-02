'use server'

/**
 * Server actions behind "Create invoice" on an inquiry or a private event.
 * Every action is for admins and event managers, and reads as that person.
 * Invoice rows themselves are written by lib/bookings/send-invoice.ts.
 */
import {
  checkInvoice,
  checkTerms,
  checkUnchanged,
  findBookingInvoices,
  findInvoicesOn,
  InvoiceInputError,
  isLiveInvoice,
  loadInvoiceDraft,
  type CheckedInvoice,
  type InvoiceDraft,
  type InvoiceInput,
  type InvoiceSource,
} from '@/lib/bookings/invoice-draft'
import { invoiceStatusLabel } from '@/lib/bookings/invoice-status'
import { saveNewInvoice, sendInvoice } from '@/lib/bookings/send-invoice'
import { squareConfig, type SquareConfig, type SquareEnvironment } from '@/lib/square/client'
import { formatCents } from '@/lib/utils/formatters'
import { logger } from '@/lib/utils/logger'
import { EVENT_MANAGER_ROLES } from '@/src/access/roles'
import type { EventInvoice } from '@/src/payload-types'
import { getAuthorizedPayload } from '@/src/utils/authorized-payload'

type Answer<T> = { ok: true; value: T } | { ok: false; error: string }

export type InvoiceSummary = Pick<
  EventInvoice,
  | 'id'
  | 'environment'
  | 'title'
  | 'status'
  | 'amountCents'
  | 'invoiceNumber'
  | 'publicUrl'
  | 'dueDate'
  | 'paidAt'
  | 'flag'
  | 'sendError'
> & { statusLabel: string }

export interface InvoicePanelData {
  /** Null hides "Create invoice": Square is not set up here. */
  environment: SquareEnvironment | null
  invoices: InvoiceSummary[]
}

const SEND_KEY = /^[0-9a-f-]{36}$/

function summarize(invoice: EventInvoice): InvoiceSummary {
  const { id, environment, title, status, amountCents, invoiceNumber, publicUrl } = invoice
  const { dueDate, paidAt, flag, sendError } = invoice
  return {
    id,
    environment,
    title,
    status,
    statusLabel: invoiceStatusLabel(status),
    amountCents,
    invoiceNumber,
    publicUrl,
    dueDate,
    paidAt,
    flag,
    sendError,
  }
}

function readSource(source: InvoiceSource): InvoiceSource {
  const { collection, id } = source
  if (collection !== 'event-inquiries' && collection !== 'events') {
    throw new Error('Invalid collection')
  }
  if (typeof id !== 'string' || !id || id.length > 128) throw new Error('Invalid id')
  return { collection, id }
}

function requireSquare(): SquareConfig {
  const square = squareConfig()
  if (!square) throw new InvoiceInputError('Square is not set up here.')
  return square
}

/** Problems written for the manager reach them; anything else is logged and stays private. */
async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    if (error instanceof InvoiceInputError) return { ok: false, error: error.message }
    logger.error('Event invoice action failed', error)
    return { ok: false, error: 'Something went wrong. Try again in a minute.' }
  }
}

export async function getInvoicePanel(source: InvoiceSource): Promise<InvoicePanelData> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  const invoices = await findInvoicesOn(payload, user, readSource(source))
  return {
    environment: squareConfig()?.environment ?? null,
    invoices: invoices.map(summarize),
  }
}

export async function startInvoice(source: InvoiceSource): Promise<Answer<InvoiceDraft>> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  return answer(() => loadInvoiceDraft(payload, user, readSource(source)))
}

export async function previewInvoice(
  source: InvoiceSource,
  input: InvoiceInput,
): Promise<Answer<Pick<CheckedInvoice, 'title' | 'terms' | 'dueDate'>>> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  return answer(async () => {
    const draft = await loadInvoiceDraft(payload, user, readSource(source))
    const { title, terms, dueDate } = checkInvoice(draft, input)
    return { title, terms, dueDate }
  })
}

export interface SendRequest {
  input: InvoiceInput
  terms: string
  /** The terms as previewed, before any edits: proof of which booking the manager read. */
  previewedTerms: string
  /** Made when the draft was opened, so pressing "Send invoice" twice sends one. */
  sendKey: string
  /** The manager saw the warning about an existing invoice and wants another. */
  sendAnother: boolean
}

/** `existing` is a warning to confirm; nothing has been sent. */
export type SendAnswer = Answer<{ sent: InvoiceSummary } | { existing: string }>

export async function sendEventInvoice(
  source: InvoiceSource,
  { input, terms, previewedTerms, sendKey, sendAnother }: SendRequest,
): Promise<SendAnswer> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  return answer(async () => {
    const square = requireSquare()
    if (!SEND_KEY.test(sendKey)) throw new Error('Invalid send key')

    const draft = await loadInvoiceDraft(payload, user, readSource(source))
    const invoices = await findBookingInvoices(payload, user, draft)
    // The second click of a double click finds its own invoice, which needs no warning.
    const others = invoices.filter(
      (invoice) =>
        isLiveInvoice(invoice) &&
        invoice.environment === square.environment &&
        invoice.sendKey !== sendKey,
    )
    if (others.length > 0 && !sendAnother) {
      const names = others.map(
        ({ title, status, amountCents }) =>
          `${title} (${invoiceStatusLabel(status).toLowerCase()}, ${formatCents(amountCents)})`,
      )
      return { existing: names.join('; ') }
    }

    const checked = checkInvoice(draft, input)
    checkUnchanged(checked, previewedTerms)
    const { request, phone, inquiryId, eventId } = draft
    const { quote } = checked.listed
    const invoice = await saveNewInvoice(payload, {
      environment: square.environment,
      title: square.environment === 'sandbox' ? `TEST ${checked.title}` : checked.title,
      terms: checkTerms(terms, checked.rentalCents),
      inquiry: inquiryId,
      event: eventId,
      recipientName: checked.recipientName,
      recipientEmail: checked.recipientEmail,
      company: checked.company || undefined,
      amountCents: checked.rentalCents,
      barMinimumCents: checked.barMinimumCents,
      overrideReason: checked.reason || undefined,
      booking: {
        taproom: request.taproom,
        date: request.date,
        startTime: request.startTime,
        hours: request.hours,
        guests: request.guests,
        space: quote.space,
        spillover: quote.spillover,
        phone: phone || undefined,
      },
      quote: { ...quote },
      rateVersion: quote.rateVersion,
      dueDate: checked.dueDate,
      sentBy: user.id,
      sendKey,
    })
    return { sent: summarize(await sendInvoice(payload, square, invoice)) }
  })
}

/** Carry on with an invoice Square did not answer for. Sends the same one, never a second. */
export async function retryEventInvoice(id: string): Promise<Answer<InvoiceSummary>> {
  const { payload, user } = await getAuthorizedPayload(EVENT_MANAGER_ROLES)
  return answer(async () => {
    const square = requireSquare()
    const invoice = await payload.findByID({
      collection: 'event-invoices',
      id,
      depth: 0,
      overrideAccess: false,
      user,
    })
    if (invoice.environment !== square.environment) {
      throw new InvoiceInputError(
        `This invoice is from Square's ${invoice.environment} and this site uses ${square.environment}.`,
      )
    }
    return summarize(await sendInvoice(payload, square, invoice))
  })
}

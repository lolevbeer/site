/**
 * Rental invoice states. Square's own values, as its API returns them, plus
 * three of ours: SENDING and SEND_FAILED cover the time before Square has
 * published the invoice, and DELETED is an invoice Square no longer has.
 */
export const INVOICE_STATUSES = [
  { value: 'SENDING', label: 'Sending' },
  { value: 'SEND_FAILED', label: 'Not sent' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PAYMENT_PENDING', label: 'Payment pending' },
  { value: 'PARTIALLY_PAID', label: 'Partly paid' },
  { value: 'PAID', label: 'Paid' },
  { value: 'PARTIALLY_REFUNDED', label: 'Partly refunded' },
  { value: 'REFUNDED', label: 'Refunded' },
  { value: 'CANCELED', label: 'Canceled' },
  { value: 'FAILED', label: 'Failed in Square' },
  { value: 'DELETED', label: 'Deleted in Square' },
] as const

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]['value']

/** Sent, or being sent, and not fully paid. The daily check asks Square about these. */
export const OPEN_INVOICE_STATUSES: InvoiceStatus[] = [
  'SENDING',
  'SCHEDULED',
  'UNPAID',
  'PAYMENT_PENDING',
  'PARTIALLY_PAID',
]

/** What staff see for a status; the raw value if Square adds one we don't know. */
export function invoiceStatusLabel(status: InvoiceStatus): string {
  return INVOICE_STATUSES.find(({ value }) => value === status)?.label ?? status
}

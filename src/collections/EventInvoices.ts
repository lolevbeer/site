/**
 * Rental invoices sent through Square for private events. Rows are written only
 * by lib/bookings: an event manager presses "Send invoice" on an inquiry or a
 * private event, then Square's webhook and the daily check keep the status true.
 * Nobody edits them by hand, and `terms` stays exactly as sent.
 */
import type { CollectionConfig } from 'payload'
import { eventManagerAccess } from '@/src/access/roles'
import { INVOICE_STATUSES } from '@/lib/bookings/invoice-status'
import { slackDiagnosticsField } from './utils/slackDiagnosticsField'

export const EventInvoices: CollectionConfig = {
  slug: 'event-invoices',
  access: {
    read: eventManagerAccess,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'title',
    listSearchableFields: ['title', 'recipientName', 'recipientEmail', 'company', 'invoiceNumber'],
    defaultColumns: [
      'title',
      'recipientName',
      'status',
      'amountCents',
      'dueDate',
      'sentAt',
      'flag',
    ],
    description:
      'Rental invoices sent through Square. The status comes from Square. To send one, open an inquiry or a private event.',
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      index: true,
      options: [...INVOICE_STATUSES],
    },
    {
      // Previews use Square's sandbox but can share the production database. Each site
      // only touches invoices from its own Square, and sandbox ones never book anything.
      name: 'environment',
      label: 'Square',
      type: 'select',
      required: true,
      options: [
        { value: 'production', label: 'Live' },
        { value: 'sandbox', label: 'Sandbox (test)' },
      ],
    },
    {
      name: 'flag',
      label: 'Needs attention',
      type: 'textarea',
      admin: { condition: (data) => Boolean(data?.flag) },
    },
    {
      name: 'sendError',
      label: 'Why it was not sent',
      type: 'textarea',
      admin: { condition: (data) => Boolean(data?.sendError) },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'inquiry',
          type: 'relationship',
          relationTo: 'event-inquiries',
          index: true,
          validate: (value: unknown, { data }: { data: unknown }) =>
            Boolean(value || (data as { event?: unknown })?.event) ||
            'An invoice needs an inquiry or an event.',
        },
        { name: 'event', type: 'relationship', relationTo: 'events', index: true },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'recipientName', type: 'text', required: true },
        { name: 'recipientEmail', type: 'email', required: true },
        { name: 'company', type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'amountCents', label: 'Rental (cents)', type: 'number', required: true, min: 1 },
        { name: 'paidCents', label: 'Paid (cents)', type: 'number' },
        {
          name: 'barMinimumCents',
          label: 'Bar minimum (cents)',
          type: 'number',
          admin: { description: 'Blank means none.' },
        },
      ],
    },
    {
      name: 'overrideReason',
      label: 'Why it differs from the quote',
      type: 'textarea',
      admin: { condition: (data) => Boolean(data?.overrideReason) },
    },
    { name: 'terms', type: 'textarea', required: true, admin: { rows: 24 } },
    {
      // The booking as invoiced. Later edits to the inquiry never change it.
      name: 'booking',
      type: 'group',
      fields: [
        { name: 'taproom', type: 'relationship', relationTo: 'locations', required: true },
        { name: 'date', type: 'text', required: true, index: true },
        { name: 'startTime', type: 'text', required: true },
        { name: 'hours', type: 'number', required: true },
        { name: 'guests', type: 'number', required: true },
        { name: 'space', type: 'text', required: true },
        { name: 'spillover', type: 'checkbox', defaultValue: false },
        { name: 'phone', type: 'text' },
      ],
    },
    // The BookingQuote (lib/bookings/quote.ts) for that space, before any change by staff.
    { name: 'quote', type: 'json', required: true },
    { name: 'rateVersion', type: 'text', required: true },
    {
      type: 'row',
      fields: [
        // YYYY-MM-DD in Pittsburgh.
        { name: 'dueDate', type: 'text', required: true },
        { name: 'sentAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'paidAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'sentBy', type: 'relationship', relationTo: 'users' },
      ],
    },
    {
      type: 'collapsible',
      label: 'Square',
      admin: { initCollapsed: true },
      fields: [
        { name: 'invoiceNumber', type: 'text' },
        { name: 'publicUrl', label: 'Payment page', type: 'text' },
        { name: 'squareInvoiceId', label: 'Square invoice ID', type: 'text', index: true },
        { name: 'squareOrderId', label: 'Square order ID', type: 'text' },
        { name: 'squareCustomerId', label: 'Square customer ID', type: 'text' },
        { name: 'squareVersion', label: 'Square version', type: 'number' },
      ],
    },
    // One per press of "Send invoice". Square gets it as the idempotency key, so a retry can't send two.
    { name: 'sendKey', type: 'text', required: true, unique: true, admin: { hidden: true } },
    // Set when payment has booked the event; until then the daily check keeps trying.
    { name: 'bookedAt', type: 'date', admin: { hidden: true } },
    // The last status and flag staff were told about, so repeat webhooks stay quiet.
    { name: 'notified', type: 'text', admin: { hidden: true } },
    slackDiagnosticsField,
  ],
  labels: { singular: 'Event Invoice', plural: 'Event Invoices' },
  defaultSort: '-createdAt',
}

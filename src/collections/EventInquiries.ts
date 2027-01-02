/**
 * Staff inbox for private-event inquiries from the form on /private-events.
 * Creates only happen through the server action (overrideAccess); the REST
 * API is not a public drop-box and staff cannot create rows in admin.
 * An inquiry becomes an Event only when its rental invoice is paid: then it is
 * marked Booked and one private Event is made (lib/bookings/book-event.ts).
 * Marking Booked by hand still creates nothing.
 *
 * `quote` is the price and review reasons worked out when the form was sent.
 * Staff can change the price on the invoice, with a reason.
 *
 * Quote fields (start time, length, drinks, company, food) are
 * required on the form but optional here: inquiries saved before they existed
 * show them blank and must stay editable. Filter company-paid inquiries with
 * the list view's Filters → "Company paying" is "Yes".
 */
import type { CollectionConfig } from 'payload'
import { adminAccess, adminFieldAccess, eventManagerAccess } from '@/src/access/roles'
import {
  EVENT_INQUIRY_ARRANGEMENTS,
  EVENT_INQUIRY_DRINKS,
  EVENT_INQUIRY_FOOD_PLANS,
  EVENT_INQUIRY_MAX_HEADCOUNT,
  EVENT_INQUIRY_MAX_TEXT,
  EVENT_INQUIRY_OCCASIONS,
  EVENT_INQUIRY_SAVED_DURATIONS,
  EVENT_INQUIRY_YES_NO,
} from '@/lib/events/inquiry'
import { INVOICE_STATUSES } from '@/lib/bookings/invoice-status'
import { slackDiagnosticsField } from './utils/slackDiagnosticsField'

export const EventInquiries: CollectionConfig = {
  slug: 'event-inquiries',
  // Saved filters, columns and sort for this list, private or shared (#374).
  enableQueryPresets: true,
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: eventManagerAccess,
    create: () => false,
    update: eventManagerAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'name',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['name', 'email', 'phone', 'companyName'],
    defaultColumns: [
      'name',
      'status',
      'invoiceStatus',
      'preferredDate',
      'startTime',
      'taproom',
      'headcount',
      'occasion',
      'companyPaid',
      'createdAt',
    ],
    description:
      'Requests from /private-events, not confirmed bookings. When a rental invoice is paid, the inquiry is marked Booked and a private event is added. Marking Booked by hand does not add one.',
  },
  fields: [
    { name: 'submissionKey', type: 'text', unique: true, admin: { hidden: true } },
    {
      type: 'row',
      fields: [
        { name: 'name', type: 'text', required: true, maxLength: 200, label: 'Requester name' },
        {
          name: 'status',
          type: 'select',
          defaultValue: 'new',
          options: [
            { label: 'New', value: 'new' },
            { label: 'Contacted', value: 'contacted' },
            { label: 'Booked', value: 'booked' },
            { label: 'Declined', value: 'declined' },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'email', type: 'email', required: true },
        { name: 'phone', type: 'text', maxLength: 32 },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'preferredDate',
          type: 'date',
          required: true,
          admin: {
            date: { pickerAppearance: 'dayOnly', displayFormat: 'MMM d, yyyy' },
          },
          label: 'Preferred date',
        },
        {
          name: 'taproom',
          type: 'relationship',
          relationTo: 'locations',
          required: true,
          label: 'Taproom',
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        {
          // HH:MM text from the form's time input, not a date field: no timezone shift.
          name: 'startTime',
          type: 'text',
          maxLength: 5,
          label: 'Start time',
          admin: { description: '24-hour, Eastern (18:30 is 6:30pm).' },
        },
        {
          name: 'duration',
          type: 'select',
          options: [...EVENT_INQUIRY_SAVED_DURATIONS],
          label: 'Length',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'flexibleDate', type: 'checkbox', defaultValue: false, label: 'Date is flexible' },
        {
          // YYYY-MM-DD strings, not date fields: no timezone shift for whole days.
          name: 'otherDates',
          type: 'text',
          hasMany: true,
          label: 'Other dates that work',
          admin: {
            condition: (data) => Boolean(data?.flexibleDate),
            description: 'YYYY-MM-DD days the guest also offered.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'headcount',
          type: 'number',
          required: true,
          min: 1,
          max: EVENT_INQUIRY_MAX_HEADCOUNT,
          label: 'Estimated guests',
        },
        {
          name: 'occasion',
          type: 'select',
          options: EVENT_INQUIRY_OCCASIONS.map(({ value, adminLabel }) => ({
            value,
            label: adminLabel,
          })),
          label: 'Occasion',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'drinks',
          type: 'select',
          options: [...EVENT_INQUIRY_DRINKS],
          label: 'Drinks',
        },
        {
          name: 'foodPlan',
          type: 'select',
          options: [...EVENT_INQUIRY_FOOD_PLANS],
          label: 'Food plan',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'companyPaid',
          type: 'select',
          options: [...EVENT_INQUIRY_YES_NO],
          label: 'Company paying',
        },
        {
          name: 'companyName',
          type: 'text',
          maxLength: 200,
          label: 'Company name',
          admin: { condition: (data) => data?.companyPaid === 'yes' },
        },
      ],
    },
    {
      name: 'arrangement',
      type: 'select',
      options: [...EVENT_INQUIRY_ARRANGEMENTS],
      label: 'Space picked',
      admin: { condition: (data) => Boolean(data?.arrangement) },
    },
    {
      // What the visitor ticked, kept word for word.
      name: 'spilloverTerms',
      type: 'textarea',
      label: 'Agreed to',
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        rows: 2,
        condition: (data) => Boolean(data?.spilloverTerms),
      },
    },
    {
      name: 'spilloverAcceptedAt',
      type: 'date',
      label: 'Agreed at',
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        date: { pickerAppearance: 'dayAndTime' },
        condition: (data) => Boolean(data?.spilloverTerms),
      },
    },
    {
      name: 'message',
      type: 'textarea',
      maxLength: EVENT_INQUIRY_MAX_TEXT,
      label: 'Event requirements / message',
      admin: { rows: 3 },
    },
    {
      // A QuoteResult (lib/bookings/quote.ts) from when the form was sent. It
      // names its rate version, so later rate edits never change it.
      name: 'quote',
      type: 'json',
      access: { create: () => false, update: () => false },
      admin: {
        components: { Field: '@/src/components/admin/QuoteSummary#InquiryQuote' },
      },
    },
    {
      name: 'invoices',
      type: 'ui',
      admin: {
        components: { Field: '@/src/components/admin/EventInvoicePanel#EventInvoicePanel' },
      },
    },
    {
      // The latest invoice's status, copied here by lib/bookings so the list can show it.
      name: 'invoiceStatus',
      label: 'Invoice',
      type: 'select',
      options: [...INVOICE_STATUSES],
      access: { create: () => false, update: () => false },
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'event',
      type: 'relationship',
      relationTo: 'events',
      admin: {
        position: 'sidebar',
        description:
          'Filled in when the invoice is paid. Pick an event here if you already made one, and no second one is created.',
      },
    },
    slackDiagnosticsField,
    {
      name: 'ipHash',
      type: 'text',
      index: true,
      // Admin-only so event managers never receive it over REST/GraphQL. The
      // public action's rate-limit query runs with overrideAccess.
      access: { read: adminFieldAccess },
      admin: { hidden: true },
    },
  ],
  labels: { singular: 'Event Inquiry', plural: 'Event Inquiries' },
  defaultSort: '-createdAt',
}

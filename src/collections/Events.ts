import type { CollectionConfig } from 'payload'
import {
  authenticatedFieldAccess,
  eventManagerAccess,
  eventManagerFieldAccess,
} from '@/src/access/roles'
import { readEvents } from '@/src/access/schedules'
import {
  eventDetailFields,
  eventTimes,
  locationField,
  organizerField,
  visibilityField,
} from '@/src/collections/shared/event-fields'

export const Events: CollectionConfig = {
  slug: 'events',
  indexes: [{ fields: ['location', 'visibility', 'date'] }],
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: readEvents,
    create: eventManagerAccess,
    update: eventManagerAccess,
    delete: eventManagerAccess,
  },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'organizer',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['organizer', 'summary'],
    defaultColumns: ['organizer', 'date', 'startTime', 'endTime', 'location', 'visibility'],
    pagination: {
      defaultLimit: 100,
    },
    components: {
      // Recurring series (a separate collection) listed above the dated table.
      beforeListTable: ['@/src/components/admin/RecurringEventsPanel#RecurringEventsPanel'],
    },
  },
  fields: [
    {
      type: 'row',
      admin: { className: 'dated-event-setup' },
      fields: [
        organizerField,
        locationField,
        visibilityField,
        {
          name: 'date',
          type: 'date',
          required: true,
          index: true,
          admin: {
            date: {
              displayFormat: 'MMM d, yyyy',
            },
          },
        },
        ...eventTimes,
      ],
    },
    {
      type: 'row',
      admin: { condition: (data) => data?.visibility === 'private' },
      fields: [
        {
          // A space name from Booking Rates. Blank, or a name no rate has, blocks the whole taproom.
          name: 'space',
          type: 'text',
          access: { read: authenticatedFieldAccess },
          admin: {
            components: { Field: '@/src/components/admin/EventSpaceField#EventSpaceField' },
          },
        },
        {
          name: 'spillover',
          label: 'Some guests will be in the open taproom',
          type: 'checkbox',
          defaultValue: false,
          access: { read: authenticatedFieldAccess },
        },
      ],
    },
    {
      name: 'dateWarning',
      type: 'ui',
      admin: {
        components: {
          Field: '@/src/components/EventDateWarning#EventDateWarning',
        },
      },
    },
    ...eventDetailFields,
    {
      name: 'invoices',
      type: 'ui',
      admin: {
        condition: (data) => data?.visibility === 'private',
        components: { Field: '@/src/components/admin/EventInvoicePanel#EventInvoicePanel' },
      },
    },
    {
      // The paid invoice that made this event. Unique, so one payment can never make two.
      name: 'invoiceKey',
      type: 'text',
      unique: true,
      access: { create: () => false, read: eventManagerFieldAccess, update: () => false },
      admin: { hidden: true },
    },
  ],
  labels: { singular: 'Event', plural: 'Events' },
}

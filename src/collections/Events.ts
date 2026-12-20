import type { CollectionConfig } from 'payload'
import { eventManagerAccess } from '@/src/access/roles'
import { readEvents } from '@/src/access/schedules'
import {
  eventDetailFields,
  locationField,
  nameRowField,
  timeRowField,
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
    nameRowField,
    {
      type: 'row',
      fields: [
        locationField,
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
      ],
    },
    timeRowField,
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
  ],
  labels: { singular: 'Event', plural: 'Events' },
}

import type { CollectionConfig } from 'payload'
import { eventManagerAccess } from '@/src/access/roles'
import { readRecurringEvents } from '@/src/access/schedules'
import {
  RECURRING_YEAR_MAX,
  RECURRING_YEAR_MIN,
  recurringDays,
  recurringOccurrences,
} from '@/src/utils/recurring-food'
import { capitalizeName } from '@/lib/utils/formatters'
import {
  bookingDetails,
  locationField,
  organizerField,
  staffNotesField,
  summaryField,
  timeRowField,
  visibilityField,
  websiteListing,
} from '@/src/collections/shared/event-fields'

/**
 * Date-less event definitions. A document describes one recurring monthly
 * pattern for one calendar year; public reads expand it into concrete events.
 */
export const RecurringEvents: CollectionConfig = {
  slug: 'recurring-events',
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  labels: {
    singular: 'Recurring Event',
    plural: 'Events Recurring',
  },
  access: {
    read: readRecurringEvents,
    create: eventManagerAccess,
    update: eventManagerAccess,
    delete: eventManagerAccess,
  },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'organizer',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['organizer', 'summary'],
    defaultColumns: ['organizer', 'day', 'year', 'location', 'active', 'visibility'],
  },
  // Payload only selects visible columns. The admin's Repeats cell needs the
  // ordinal choices even when the separate Occurrences column is hidden.
  select: ({ operation, req, select }) => {
    if (
      operation === 'read' &&
      req.payloadAPI === 'local' &&
      req.user &&
      select?.day === true &&
      select.occurrences === undefined
    ) {
      return { ...select, occurrences: true }
    }
  },
  indexes: [{ fields: ['year', 'location', 'active'] }],
  fields: [
    {
      type: 'row',
      admin: { className: 'series-setup' },
      fields: [
        organizerField,
        locationField,
        { ...visibilityField, label: 'Visibility', admin: { isClearable: false } },
        {
          type: 'row',
          admin: { className: 'inline-checkbox' },
          fields: [
            {
              name: 'year',
              type: 'number',
              required: true,
              defaultValue: () => new Date().getFullYear(),
              min: RECURRING_YEAR_MIN,
              max: RECURRING_YEAR_MAX,
              index: true,
              label: 'Year',
            },
            {
              name: 'active',
              type: 'checkbox',
              required: true,
              defaultValue: true,
              index: true,
              label: 'Active',
              admin: {
                components: { Cell: '@/src/components/admin/SeriesCells#ActiveCell' },
              },
            },
          ],
        },
        ...timeRowField.fields,
        {
          name: 'day',
          label: 'Repeats',
          type: 'select',
          required: true,
          options: recurringDays.map((day) => ({ label: capitalizeName(day), value: day })),
          admin: {
            className: 'series-weekday',
            placeholder: 'Weekday',
            isClearable: false,
            components: { Cell: '@/src/components/admin/SeriesCells#RepeatsCell' },
          },
        },
        {
          name: 'occurrences',
          label: 'Occurrences',
          type: 'select',
          hasMany: true,
          required: true,
          options: recurringOccurrences.map((occurrence) => ({
            label: capitalizeName(occurrence),
            value: occurrence,
          })),
          admin: {
            components: { Field: '@/src/components/admin/SeriesDates#OccurrencePicker' },
          },
        },
      ],
    },
    {
      name: 'excludedDates',
      label: 'Skipped dates',
      type: 'array',
      admin: {
        components: { Field: '@/src/components/admin/SeriesDates#SeriesDates' },
      },
      fields: [
        {
          name: 'date',
          type: 'date',
          required: true,
          admin: {
            date: { pickerAppearance: 'dayOnly', displayFormat: 'MMM d, yyyy' },
          },
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'series-notes' },
      fields: [summaryField, staffNotesField],
    },
    websiteListing,
    bookingDetails,
  ],
}

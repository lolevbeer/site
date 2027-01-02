/**
 * Private-event prices: bookable spaces, seasonal adjustments and the settings
 * that apply to every booking. One global, so a single version covers every
 * rate: each save keeps a version, and a quote stores the ID of the one it used.
 * `lib/bookings/quote.ts` turns these into a price. Dollars here, cents there.
 */
import type { Field, GlobalConfig, NumberField, Validate } from 'payload'
import { eventManagerAccess } from '@/src/access/roles'
import { EVENT_INQUIRY_START_TIMES } from '@/lib/events/inquiry'
import { WEEKDAYS_FROM_SUNDAY } from '@/lib/types/location'
import { capitalizeName, formatTime } from '@/lib/utils/formatters'
import { MONTHS } from '@/lib/utils/schedule-heatmap'

const weekdayOptions = WEEKDAYS_FROM_SUNDAY.map((day) => ({
  label: capitalizeName(day),
  value: day,
}))

const dollars = (name: string, label: string, options: Partial<NumberField> = {}): NumberField =>
  ({
    name,
    label,
    type: 'number',
    min: 0,
    admin: { step: 0.01 },
    ...options,
  }) as NumberField

/** One side of the week: the base rental and its bar minimum. */
const weekRate = (name: 'sunThu' | 'friSat', label: string): Field => ({
  name,
  label,
  type: 'group',
  fields: [
    {
      type: 'row',
      fields: [
        dollars('rental', 'Rental ($)', { required: true, defaultValue: 0 }),
        dollars('minimumFlat', 'Bar minimum ($)'),
        dollars('minimumPerGuest', 'Bar minimum per guest ($)'),
      ],
    },
  ],
})

/** Adjustments pick spaces by name, so two spaces can't share one. */
const uniqueSpaceNames: Validate = (value) => {
  const names = (Array.isArray(value) ? value : []).map((space) => space?.name?.trim())
  const repeated = names.find((name, index) => name && names.indexOf(name) !== index)
  return repeated ? `Two spaces are named "${repeated}". Give each its own name.` : true
}

const knownSpaceNames: Validate = (value, { data }) => {
  const spaces = (data as { spaces?: { name?: string }[] } | undefined)?.spaces ?? []
  const unknown = (Array.isArray(value) ? value : []).find(
    (name) => !spaces.some((space) => space.name === name),
  )
  return unknown ? `No space is named "${unknown}".` : true
}

const spaceFields: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'name', type: 'text', required: true },
      { name: 'taproom', type: 'relationship', relationTo: 'locations', required: true },
      {
        name: 'type',
        type: 'select',
        required: true,
        options: [
          { label: 'Table', value: 'table' },
          { label: 'Semi-private', value: 'semi-private' },
          { label: 'Buyout', value: 'buyout' },
        ],
      },
    ],
  },
  {
    type: 'row',
    fields: [
      { name: 'minGuests', label: 'Fewest guests', type: 'number', required: true, min: 1 },
      {
        name: 'maxGuests',
        label: 'Most guests',
        type: 'number',
        min: 1,
        admin: { description: 'Blank means no limit.' },
      },
      {
        name: 'spilloverMaxGuests',
        label: 'Most with spillover',
        type: 'number',
        min: 1,
        admin: {
          description:
            'Above "Most guests", customers may still pick this space and let guests use the open taproom. Blank means they may not.',
        },
      },
      {
        name: 'latestEnd',
        label: 'Must end by',
        type: 'select',
        options: EVENT_INQUIRY_START_TIMES.map((time) => ({
          label: formatTime(time),
          value: time,
        })),
        admin: {
          description: 'A booking that ends in time gets this space over one with no end time.',
        },
      },
      {
        name: 'blocks',
        label: 'While booked, blocks',
        type: 'select',
        required: true,
        defaultValue: 'space',
        options: [
          { label: 'Nothing else', value: 'nothing' },
          { label: 'This space', value: 'space' },
          { label: 'The whole taproom', value: 'taproom' },
        ],
      },
    ],
  },
  weekRate('sunThu', 'Sunday to Thursday'),
  weekRate('friSat', 'Friday and Saturday'),
  {
    type: 'row',
    fields: [
      {
        name: 'tabTaxPercent',
        label: 'Tab tax (%)',
        type: 'number',
        required: true,
        min: 0,
        max: 100,
      },
      {
        name: 'weekdays',
        label: 'Days customers can book',
        type: 'select',
        hasMany: true,
        required: true,
        defaultValue: [...WEEKDAYS_FROM_SUNDAY],
        options: weekdayOptions,
        admin: { description: 'Any other day goes to staff with a price filled in.' },
      },
      {
        name: 'instantCheckout',
        type: 'checkbox',
        defaultValue: false,
        label: 'Instant checkout',
      },
    ],
  },
]

const adjustmentFields: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'name', type: 'text', required: true },
      {
        name: 'amount',
        label: 'Change',
        type: 'number',
        required: true,
        admin: { description: 'Negative takes money off: -20 is 20% or $20 off.' },
      },
      {
        name: 'unit',
        type: 'select',
        required: true,
        defaultValue: 'percent',
        options: [
          { label: 'Percent', value: 'percent' },
          { label: 'Dollars', value: 'dollar' },
        ],
      },
      {
        name: 'appliesTo',
        label: 'Changes',
        type: 'select',
        required: true,
        defaultValue: 'rental',
        options: [
          { label: 'Base rental', value: 'rental' },
          { label: 'Bar minimum', value: 'bar-minimum' },
          { label: 'Both', value: 'both' },
        ],
      },
      { name: 'active', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    type: 'row',
    fields: [
      {
        name: 'months',
        type: 'select',
        hasMany: true,
        options: MONTHS.map((label, index) => ({ label, value: String(index + 1) })),
      },
      {
        name: 'startDate',
        label: 'First day',
        type: 'date',
        admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'MMM d, yyyy' } },
      },
      {
        name: 'endDate',
        label: 'Last day',
        type: 'date',
        admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'MMM d, yyyy' } },
      },
    ],
  },
  {
    type: 'row',
    fields: [
      { name: 'weekdays', type: 'select', hasMany: true, options: weekdayOptions },
      {
        name: 'spaces',
        type: 'text',
        hasMany: true,
        validate: knownSpaceNames as never,
        admin: { description: 'Space names, exactly as on the Spaces tab.' },
      },
    ],
  },
]

const ROW_LABEL = '@/src/components/admin/BookingRateRowLabel#BookingRateRowLabel'

const wholeNumber = (name: string, label: string, defaultValue: number, min = 0): NumberField =>
  ({ name, label, type: 'number', required: true, min, defaultValue }) as NumberField

export const BookingRates: GlobalConfig = {
  slug: 'booking-rates',
  label: 'Booking Rates',
  admin: {
    group: 'Food & Events',
    description: 'Prices for private events. Saving never changes a quote already given.',
  },
  access: {
    read: eventManagerAccess,
    readVersions: eventManagerAccess,
    update: eventManagerAccess,
  },
  // 0 keeps every version: quotes point at the one they used.
  versions: { max: 0 },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Spaces',
          fields: [
            {
              name: 'spaces',
              type: 'array',
              labels: { singular: 'Space', plural: 'Spaces' },
              validate: uniqueSpaceNames as never,
              admin: { initCollapsed: true, components: { RowLabel: ROW_LABEL } },
              fields: spaceFields,
            },
          ],
        },
        {
          label: 'Adjustments',
          fields: [
            {
              name: 'adjustments',
              type: 'array',
              labels: { singular: 'Adjustment', plural: 'Adjustments' },
              admin: {
                initCollapsed: true,
                components: { RowLabel: ROW_LABEL },
                description:
                  'Blank months, dates, days or spaces mean all of them. Percentages are of the base price, never of extra hours.',
              },
              fields: adjustmentFields,
            },
          ],
        },
        {
          label: 'Settings',
          fields: [
            {
              name: 'taprooms',
              label: 'Maximum guests',
              type: 'array',
              labels: { singular: 'Taproom', plural: 'Taprooms' },
              admin: {
                description:
                  'While a taproom has no limit, its buyouts and spillover bookings go to staff and it has no online checkout.',
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'taproom',
                      type: 'relationship',
                      relationTo: 'locations',
                      required: true,
                    },
                    { name: 'maxGuests', label: 'Maximum guests', type: 'number', min: 1 },
                  ],
                },
              ],
            },
            {
              name: 'settings',
              type: 'group',
              label: false,
              fields: [
                {
                  type: 'row',
                  fields: [
                    wholeNumber('includedHours', 'Hours included', 3, 1),
                    dollars('extraHourPrice', 'Extra hour ($)', {
                      required: true,
                      defaultValue: 150,
                    }),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    wholeNumber('minimumNoticeDays', 'Minimum notice (days)', 14),
                    wholeNumber('gapMinutes', 'Gap between bookings (minutes)', 60),
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    wholeNumber('quoteDays', 'Quotes stay good for (days)', 7, 1),
                    wholeNumber(
                      'checkoutHoldMinutes',
                      'Hold a slot during checkout (minutes)',
                      30,
                      1,
                    ),
                  ],
                },
                {
                  name: 'customerCheckout',
                  type: 'checkbox',
                  defaultValue: false,
                  label: 'Let customers pay online',
                  admin: {
                    description: 'Online checkout is not built yet, so this does nothing for now.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Try a booking',
          fields: [
            {
              name: 'tryBooking',
              type: 'ui',
              admin: {
                components: { Field: '@/src/components/admin/TryBooking#TryBooking' },
              },
            },
          ],
        },
      ],
    },
  ],
}

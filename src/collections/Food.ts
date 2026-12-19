import type { CollectionConfig } from 'payload'
import { foodManagerAccess } from '@/src/access/roles'
import { readFood } from '@/src/access/schedules'
import { locationField } from '@/src/collections/shared/event-fields'

export const Food: CollectionConfig = {
  slug: 'food',
  indexes: [{ fields: ['location', 'date'] }],
  access: {
    read: readFood,
    create: foodManagerAccess,
    update: foodManagerAccess,
    delete: foodManagerAccess,
  },
  labels: { singular: 'Food Booking', plural: 'Food Bookings' },
  admin: {
    group: 'Food & Events',
    useAsTitle: 'vendorName',
    defaultColumns: ['vendor', 'date', 'location', 'startTime'],
    pagination: {
      defaultLimit: 100,
    },
    description:
      'Dated vendor bookings. To replace recurring food, also skip that recurring date in Food Recurring.',
    components: {
      // Food Recurring grid slots listed above the dated table.
      beforeListTable: ['@/src/components/admin/RecurringFoodPanel#RecurringFoodPanel'],
    },
  },
  fields: [
    {
      name: 'vendorName',
      type: 'text',
      admin: {
        hidden: true,
        // Payload 4 still lists `hidden` fields as list columns; Vendor already shows the name.
        disabled: { column: true },
        description: 'Auto-populated vendor name for display',
      },
      hooks: {
        beforeChange: [
          async ({ data, req }) => {
            if (data?.vendor) {
              // As the editor; food vendors (and their name) are publicly readable.
              const vendorDoc = await req.payload.findByID({
                collection: 'food-vendors',
                id: typeof data.vendor === 'object' ? data.vendor.id : data.vendor,
                req,
                overrideAccess: false,
              })
              return vendorDoc?.name || ''
            }
            return ''
          },
        ],
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'vendor',
          type: 'relationship',
          relationTo: 'food-vendors',
          required: true,
          index: true,
          admin: {
            description: 'Food vendor serving on this date.',
            sortOptions: 'name',
          },
          label: 'Vendor',
        },
        locationField,
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'date',
          type: 'date',
          required: true,
          index: true,
          admin: {
            date: {
              displayFormat: 'MMM d, yyyy',
            },
            width: '50%',
          },
          label: 'Service date',
        },
        {
          name: 'startTime',
          type: 'date',
          admin: {
            date: {
              pickerAppearance: 'timeOnly',
              displayFormat: 'h:mm a',
            },
            width: '50%',
          },
          label: 'Start time',
        },
      ],
    },
    {
      name: 'dateWarning',
      type: 'ui',
      admin: {
        components: {
          Field: '@/src/components/FoodDateWarning#FoodDateWarning',
        },
      },
    },
  ],
}

import type { CollectionConfig } from 'payload'
import { adminAccess } from '@/src/access/roles'

export const HolidayHours: CollectionConfig = {
  slug: 'holiday-hours',
  labels: { singular: 'Special Hours', plural: 'Special Hours' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'date', 'locations', 'type'],
    group: 'Taproom Operations',
    description: 'Holiday closures and special opening hours by taproom.',
  },
  access: {
    read: () => true,
    create: adminAccess,
    update: adminAccess,
    delete: adminAccess,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: {
        description: "For example, Christmas Day or New Year's Eve.",
      },
      label: 'Occasion',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'date',
          type: 'date',
          required: true,
          admin: {
            date: {
              pickerAppearance: 'dayOnly',
              displayFormat: 'MMM d, yyyy',
            },
          },
        },
        {
          name: 'type',
          type: 'select',
          required: true,
          defaultValue: 'closed',
          options: [
            { label: 'Closed', value: 'closed' },
            { label: 'Modified Hours', value: 'modified' },
          ],
          label: 'Hours change',
        },
      ],
    },
    {
      name: 'hours',
      type: 'group',
      admin: {
        condition: (data) => data?.type === 'modified',
        hideGutter: true,
      },
      fields: [
        {
          type: 'row',
          admin: { className: 'compact-pair' },
          fields: [
            {
              name: 'open',
              type: 'date',
              admin: {
                date: {
                  pickerAppearance: 'timeOnly',
                  displayFormat: 'h:mm a',
                },
              },
            },
            {
              name: 'close',
              type: 'date',
              admin: {
                date: {
                  pickerAppearance: 'timeOnly',
                  displayFormat: 'h:mm a',
                },
              },
            },
          ],
        },
      ],
    },
    {
      name: 'locations',
      type: 'relationship',
      relationTo: 'locations',
      hasMany: true,
      required: true,
      label: 'Taprooms',
    },
    {
      name: 'note',
      type: 'textarea',
      admin: {
        rows: 3,
        description: 'Shown publicly, e.g. "Closed for the holiday".',
      },
      label: 'Public notice',
    },
  ],
}

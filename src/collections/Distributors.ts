import type { CollectionConfig } from 'payload'
import { adminAccess } from '@/src/access/roles'
import { CUSTOMER_TYPES, US_STATES } from '@/lib/distributors/fields'
import { isCountryCode } from '@/lib/distributors/country'

export const Distributors: CollectionConfig = {
  slug: 'distributors',
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: () => true,
    create: adminAccess,
    update: adminAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Website',
    useAsTitle: 'name',
    // The list's search box; without this it matches the title field only.
    listSearchableFields: ['name', 'city', 'address'],
    defaultColumns: ['name', 'city', 'state', 'country', 'customerType', 'active'],
    pagination: {
      defaultLimit: 100,
    },
    description:
      'Public beer-map locations. Bulk import: Sync > Distributor CSV. Preview with Dry run first.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          type: 'row',
          admin: { className: 'inline-checkbox' },
          fields: [
            { name: 'name', type: 'text', required: true, label: 'Business name' },
            { name: 'active', type: 'checkbox', defaultValue: true, label: 'Show in directory' },
          ],
        },
        {
          name: 'customerType',
          type: 'select',
          admin: { width: '35%' },
          options: [...CUSTOMER_TYPES],
          index: true,
          label: 'Customer type',
        },
      ],
    },
    {
      name: 'address',
      type: 'text',
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'city',
          type: 'text',
        },
        {
          name: 'state',
          type: 'text',
          admin: {
            description: 'Use two letters for US states.',
          },
          label: 'State / province',
        },
        {
          name: 'zip',
          type: 'text',
          label: 'Postal code',
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        {
          name: 'country',
          type: 'text',
          index: true,
          // Enforced here, not only in the CSV parser, so admin edits obey it too
          validate: (value: string | null | undefined) =>
            !value ||
            isCountryCode(value) ||
            'Country must be a two-letter ISO code, e.g. NL, JP, GB',
          admin: {
            placeholder: 'e.g. NL, JP, GB',
            description: 'Blank means US.',
          },
          label: 'Country code',
        },
        {
          name: 'region',
          type: 'select',
          options: [...US_STATES],
          index: true,
          admin: {
            description: 'Leave blank outside the US.',
          },
          label: 'US directory state',
        },
      ],
    },
    {
      name: 'location',
      type: 'point',
      required: true,
      admin: {
        description: 'Required for the beer map.',
      },
      label: 'Map',
    },
    {
      type: 'collapsible',
      label: 'Public contact',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'phone',
              type: 'text',
              label: 'Public phone',
            },
            {
              name: 'website',
              type: 'text',
              // Enforced here, not only in the CSV parser, so admin edits obey it too
              validate: (value: string | null | undefined) =>
                !value ||
                /^https?:\/\//i.test(value) ||
                'Website must start with http:// or https://',
              admin: {
                description: 'Start with http:// or https://.',
              },
              label: 'Public website',
            },
          ],
        },
      ],
    },
  ],
  labels: { singular: 'Distributor', plural: 'Distributors' },
}

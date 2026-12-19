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
    defaultColumns: ['name', 'city', 'country', 'customerType', 'active'],
    pagination: {
      defaultLimit: 100,
    },
    description:
      'Public beer-map locations. Bulk import in Tools > Sync > Distributor CSV; preview with Dry run first.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          label: 'Business name',
        },
        {
          name: 'customerType',
          type: 'select',
          options: [...CUSTOMER_TYPES],
          index: true,
          label: 'Customer type',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'address',
          type: 'text',
          required: true,
          admin: { width: '70%' },
        },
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
            width: '30%',
            description:
              'Two-letter ISO country code (e.g., NL, JP, GB). Leave blank for the United States.',
          },
          label: 'Country code',
        },
      ],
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
            description: 'US state abbreviation (e.g., PA, NY); free text outside the US',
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
      name: 'region',
      type: 'select',
      options: [...US_STATES],
      index: true,
      admin: {
        description:
          'US venues only: the state or DC. The CSV import defaults it to the state. Leave blank outside the US; those venues group by country.',
      },
      label: 'US directory state',
    },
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
            !value || /^https?:\/\//i.test(value) || 'Website must start with http:// or https://',
          admin: {
            description: 'Website URL, starting with http:// or https://',
          },
          label: 'Public website',
        },
      ],
    },
    {
      name: 'location',
      type: 'point',
      required: true,
      admin: {
        description: 'Geographic coordinates [longitude, latitude]',
      },
      label: 'Map coordinates',
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: 'Whether this location is currently active',
        position: 'sidebar',
      },
      label: 'Show in directory',
    },
  ],
  labels: { singular: 'Distributor', plural: 'Distributors' },
}

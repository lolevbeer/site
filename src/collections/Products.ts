/** Non-beer menu items, with content fields together and display badges secondary. */
import type { CollectionConfig } from 'payload'
import { adminAccess, hasRole } from '@/src/access/roles'
import { OTHER_MENU_CATEGORIES } from '@/lib/config/other-menu'

export const Products: CollectionConfig = {
  slug: 'products',
  labels: { singular: 'Other Menu Item', plural: 'Other Menu Items' },
  admin: {
    group: 'Taproom Operations',
    useAsTitle: 'name',
    defaultColumns: ['name', 'category', 'price', 'abv', 'guestTap'],
    description: 'Other items selectable on menus. Maintain brewery beers in Beer Catalog.',
  },
  access: {
    read: () => true,
    create: ({ req: { user } }) => hasRole(user, ['admin', 'beer-manager', 'bartender']),
    update: ({ req: { user } }) => hasRole(user, ['admin', 'beer-manager', 'bartender']),
    delete: adminAccess,
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'name', label: 'Item name', type: 'text', required: true },
        {
          name: 'category',
          label: 'Menu category',
          type: 'select',
          options: [...OTHER_MENU_CATEGORIES],
          admin: {
            description: 'Items without a category still appear on the menu.',
          },
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        {
          name: 'price',
          label: 'Display price',
          type: 'text',
          admin: { placeholder: 'e.g. $5.00' },
        },
        {
          name: 'abv',
          label: 'ABV (%)',
          type: 'number',
          admin: { step: 0.1 },
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        { name: 'guestTap', label: 'Guest Tap badge', type: 'checkbox', defaultValue: false },
        { name: 'collab', label: 'Collab badge', type: 'checkbox', defaultValue: false },
      ],
    },
    {
      name: 'options',
      label: 'Menu options',
      type: 'text',
      hasMany: true,
      admin: { description: 'Press Enter or Tab after each choice.' },
    },
    { name: 'description', type: 'textarea', admin: { rows: 3 } },
  ],
}

import type { GlobalConfig } from 'payload'
import { adminAccess } from '@/src/access/roles'

export const ComingSoon: GlobalConfig = {
  slug: 'coming-soon',
  label: 'Coming Soon Beers',
  admin: {
    group: 'Beer Catalog',
  },
  access: {
    read: () => true,
    update: adminAccess,
  },
  fields: [
    {
      name: 'beers',
      label: 'Upcoming releases',
      type: 'array',
      labels: { singular: 'Release', plural: 'Releases' },
      admin: {
        className: 'upcoming-releases',
        description:
          'Choose a published beer or just a planned style. Draft beers stay hidden. Drag to reorder.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'beer',
              label: 'Beer',
              type: 'relationship',
              relationTo: 'beers',
              admin: {
                placeholder: 'Choose a beer',
                sortOptions: 'name',
              },
            },
            {
              name: 'style',
              label: 'Planned style',
              type: 'relationship',
              relationTo: 'styles',
              admin: {
                placeholder: 'Choose a style',
                condition: (_data, siblingData) => !siblingData?.beer,
                sortOptions: 'name',
              },
            },
          ],
        },
      ],
    },
  ],
}

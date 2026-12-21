/**
 * Site-wide SEO defaults and per-hub-page meta overrides.
 * Covers every static URL in lib/seo/sitemap-entries.ts.
 */
import type { GlobalConfig } from 'payload'
import { DEFAULT_TITLE_TEMPLATE } from '@/lib/utils/seo'
import { adminAccess } from '@/src/access/roles'
import { hubSeoGroup } from '@/src/fields/seo'

/** Hub pages in the Pages tab, keyed by SiteSeo `pages.*` name. Keep in sync with STATIC_INFO_PAGES + home/beer/events/food. */
const PAGE_LABELS = {
  home: 'Home (/)',
  beer: 'Beer catalog (/beer)',
  events: 'Events (/events)',
  food: 'Food (/food)',
  privateEvents: 'Private events (/private-events)',
  beerMap: 'Beer map (/beer-map)',
  donate: 'Donations (/donate)',
  jobs: 'Jobs list (/jobs)',
  about: 'About (/about)',
  faq: 'FAQ (/faq)',
  accessibility: 'Accessibility (/accessibility)',
  privacy: 'Privacy (/privacy)',
  terms: 'Terms (/terms)',
}

export type SiteSeoPageKey = keyof typeof PAGE_LABELS

/** Hub pages whose component renders the `intro` field. */
export const INTRO_PAGE_KEYS = [
  'beer',
  'events',
  'food',
  'privateEvents',
] as const satisfies readonly SiteSeoPageKey[]
const introKeys = new Set<string>(INTRO_PAGE_KEYS)

export const SiteSeo: GlobalConfig = {
  slug: 'site-seo',
  label: 'SEO',
  admin: {
    group: 'Website',
    description: 'For an individual beer, taproom or job, use Search & sharing on its own record.',
  },
  access: {
    read: () => true,
    update: adminAccess,
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Site defaults',
          description: 'Used when a page leaves its SEO fields blank.',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'defaultTitle',
                  type: 'text',
                  label: 'Default title',
                  admin: {
                    description: 'Homepage title and fallback for other pages.',
                  },
                },
                {
                  name: 'titleTemplate',
                  type: 'text',
                  label: 'Title template',
                  admin: {
                    placeholder: DEFAULT_TITLE_TEMPLATE,
                    description: 'Use %s where the page title belongs.',
                  },
                },
              ],
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'description',
                  type: 'textarea',
                  label: 'Default meta description',
                  maxLength: 320,
                  admin: {
                    rows: 3,
                    description: 'Leave blank to use the taproom-based description.',
                  },
                },
                {
                  name: 'ogImage',
                  type: 'upload',
                  relationTo: 'media',
                  label: 'Default social-share image',
                  admin: { description: 'Recommended: 1200 × 630 px.' },
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'compact-pair' },
              fields: [
                {
                  name: 'twitterSite',
                  type: 'text',
                  label: 'X site handle',
                  admin: { placeholder: '@lolevbeer' },
                },
                {
                  name: 'twitterCreator',
                  type: 'text',
                  label: 'X creator handle',
                  admin: { placeholder: '@lolevbeer' },
                },
              ],
            },
            {
              name: 'keywords',
              type: 'text',
              hasMany: true,
              label: 'Default keywords',
              admin: {
                description:
                  'Press Enter after each keyword. Taproom names are added automatically.',
              },
            },
          ],
        },
        {
          label: 'Pages',
          description:
            'Open a page to override its defaults. Leave the site name out of titles except on Home.',
          fields: [
            {
              name: 'pages',
              type: 'group',
              label: false,
              admin: { className: 'seo-pages' },
              fields: Object.entries(PAGE_LABELS).map(([key, label]) => ({
                type: 'collapsible',
                label,
                admin: { initCollapsed: true },
                fields: [hubSeoGroup(key, introKeys.has(key))],
              })),
            },
          ],
        },
      ],
    },
  ],
}

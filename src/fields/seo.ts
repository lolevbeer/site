/**
 * Shared SEO field group for globals and collections.
 * Empty fields mean "use the code fallback" so existing pages keep working.
 */
import type { Field, GroupField, TextField } from 'payload'

const seoFields: Field[] = [
  // Search and social fields side by side; a narrow column (the Beers sidebar) stacks them.
  {
    type: 'row',
    fields: [
      {
        name: 'title',
        type: 'text',
        label: 'Search-result title',
        admin: {
          description:
            'Browser tab and SERP title. Leave blank to keep the auto-generated title. Do not append "• Lolev Beer" on hub pages; the site title template adds it.',
        },
      },
      {
        name: 'ogTitle',
        type: 'text',
        label: 'Social-share title',
        admin: {
          description:
            'Optional. Defaults to Search-result title (plus site name where applicable).',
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
        label: 'Search-result description',
        maxLength: 320,
        admin: {
          rows: 3,
          description: 'SERP snippet. Aim for ~150–160 characters.',
        },
      },
      {
        name: 'ogDescription',
        type: 'textarea',
        label: 'Social-share description',
        maxLength: 320,
        admin: {
          rows: 2,
          description: 'Optional. Defaults to Search-result description.',
        },
      },
    ],
  },
  {
    name: 'ogImage',
    type: 'upload',
    relationTo: 'media',
    label: 'Social-share image',
    admin: {
      description:
        'Optional social share image (1200×630 recommended). Falls back to the site default.',
    },
  },
  {
    name: 'keywords',
    type: 'text',
    hasMany: true,
    label: 'Keywords',
    admin: {
      description: 'Optional. Press Enter after each keyword. Mostly legacy; Google ignores these.',
    },
  },
  {
    name: 'noIndex',
    type: 'checkbox',
    label: 'Hide from search results',
    defaultValue: false,
    admin: {
      description:
        'Ask search engines not to list this page in results. Links on it are still followed, and it is left out of the sitemap.',
    },
  },
]

/** Canonical override; hub pages omit it because their path is fixed. */
const canonicalPathField: TextField = {
  name: 'canonicalPath',
  type: 'text',
  label: 'Canonical path',
  // A relative or full-URL value would emit a wrong canonical, and the sitemap drops any page
  // whose canonical differs from its own path, so reject malformed values at save time.
  validate: (value: string | null | undefined) => {
    const path = value?.trim()
    if (!path) return true
    if (!/^\/(?!\/)[^\s?#]*$/.test(path) || (path.length > 1 && path.endsWith('/'))) {
      return 'Use a path like /beer/lupula: start with a single /, no spaces, query, or trailing slash.'
    }
    return true
  },
  admin: {
    description:
      'Optional override, e.g. /beer or /lawrenceville. Must start with /. Leave blank for the normal URL.',
  },
}

/** Hub-page body copy shown under the page heading; blank shows nothing. */
const introField: Field = {
  name: 'intro',
  type: 'textarea',
  label: 'Visible page introduction',
  admin: {
    rows: 3,
    description:
      'Optional short paragraph shown under the page heading (Beer, Events, Food). Good for search and AI answers; leave blank to show nothing.',
  },
}

function seoGroup(
  name: string,
  label: string,
  description: string,
  extraFields: Field[] = [],
): GroupField {
  return {
    name,
    type: 'group',
    label,
    admin: { description },
    fields: [...seoFields, ...extraFields],
  }
}

/** Hub-page SEO group: no canonical (path is fixed per page key); `withIntro` adds the intro paragraph. */
export const hubSeoGroup = (name: string, label: string, withIntro = false): GroupField =>
  seoGroup(
    name,
    label,
    `Meta for ${label}. Blank fields keep the code defaults.`,
    withIntro ? [introField] : [],
  )

/** SEO group for collections with public document URLs; callers place it (Beers, Jobs, Locations nest it in a "Search & sharing" disclosure). */
export const documentSeoField = seoGroup(
  'seo',
  'SEO',
  'Optional overrides for this document’s public page. Blank fields keep the auto-generated title and description.',
  [canonicalPathField],
)

/**
 * Shared SEO field group for globals and collections.
 * Empty fields mean "use the code fallback" so existing pages keep working.
 */
import type { Field, GroupField, TextField } from 'payload'

const metadataRows: Field[] = [
  // Search and social fields side by side; a narrow column (the Beers sidebar) stacks them.
  {
    type: 'row',
    fields: [
      {
        name: 'title',
        type: 'text',
        label: 'Search-result title',
        admin: {
          description: 'Leave blank for the generated title.',
        },
      },
      {
        name: 'ogTitle',
        type: 'text',
        label: 'Social-share title',
        admin: {
          description: 'Defaults to the search title.',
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
          rows: 2,
          description: 'Aim for 150–160 characters.',
        },
      },
      {
        name: 'ogDescription',
        type: 'textarea',
        label: 'Social-share description',
        maxLength: 320,
        admin: {
          rows: 2,
          description: 'Defaults to the search description.',
        },
      },
    ],
  },
]

const socialImage: Field = {
  name: 'ogImage',
  type: 'upload',
  relationTo: 'media',
  label: 'Social-share image',
  admin: { description: 'Recommended: 1200 × 630 px. Blank uses the default image.' },
}

const keywords: Field = {
  name: 'keywords',
  type: 'text',
  hasMany: true,
  label: 'Keywords',
  admin: { description: 'Press Enter after each keyword. Google ignores these.' },
}

const noIndex: Field = {
  name: 'noIndex',
  type: 'checkbox',
  label: 'Hide from search results',
  defaultValue: false,
  admin: { description: 'Also removes the page from the sitemap. Links can still be followed.' },
}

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
    rows: 2,
    description: 'Shown on the website below the page heading.',
  },
}

/** The surrounding disclosure already names this page. Hub URLs are fixed. */
export function hubSeoGroup(name: string, withIntro: boolean): GroupField {
  return {
    name,
    type: 'group',
    label: false,
    admin: { hideGutter: true },
    fields: [
      ...metadataRows,
      { type: 'row', fields: [socialImage, withIntro ? introField : keywords] },
      withIntro ? { type: 'row', fields: [keywords, noIndex] } : noIndex,
    ],
  }
}

/** Beers, jobs and locations can also override their canonical URL. */
export const documentSeoField: GroupField = {
  name: 'seo',
  type: 'group',
  label: 'SEO',
  admin: { description: 'Leave fields blank to keep this page’s automatic defaults.' },
  fields: [...metadataRows, socialImage, keywords, noIndex, canonicalPathField],
}

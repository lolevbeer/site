/**
 * Open roles, scoped to a taproom. Anonymous REST/GraphQL read is active jobs
 * only; admins also see inactive openings. Saving an active opening publishes it immediately.
 */
import type { CollectionConfig, PayloadRequest } from 'payload'
import { revalidatePath } from 'next/cache'
import { adminAccess, hasRole } from '@/src/access/roles'
import { generateUniqueSlug } from './utils/generateUniqueSlug'
import { simpleEditor, syncPlainCopy, validateHeadingOrder } from '@/src/fields/rich-text'
import { documentSeoField } from '@/src/fields/seo'
import { afterFirstSave } from './utils/afterFirstSave'

/**
 * Populated location slug, or a lookup when the field is still an id. The
 * lookup runs as the editor (`req`); locations are publicly readable.
 */
async function locationSlugForJob(
  location: unknown,
  req: PayloadRequest | undefined,
): Promise<string | undefined> {
  if (typeof location === 'object' && location && 'slug' in location) {
    return typeof location.slug === 'string' ? location.slug : undefined
  }
  if (!location || !req?.payload) return undefined
  const id =
    typeof location === 'object' && 'id' in location ? String(location.id) : String(location)
  try {
    const loc = await req.payload.findByID({
      collection: 'locations',
      id,
      depth: 0,
      req,
      overrideAccess: false,
    })
    return loc?.slug || undefined
  } catch {
    return undefined
  }
}

export const Jobs: CollectionConfig = {
  slug: 'jobs',
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: ({ req: { user } }) => {
      if (hasRole(user, 'admin')) return true
      return { active: { equals: true } }
    },
    create: adminAccess,
    update: adminAccess,
    delete: adminAccess,
  },
  admin: {
    group: 'Hiring',
    useAsTitle: 'title',
    defaultColumns: ['title', 'location', 'employmentType', 'active', 'closesOn'],
    description: 'Openings listed at /jobs (footer link). Applications land in Job Applications.',
  },
  fields: [
    {
      type: 'row',
      admin: { className: 'inline-checkbox' },
      fields: [
        {
          name: 'title',
          type: 'text',
          required: true,
          label: 'Job title',
        },
        {
          name: 'active',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description: 'Saving publishes immediately. A closing date does not unpublish it.',
          },
          label: 'Published on website',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'location',
          type: 'relationship',
          relationTo: 'locations',
          required: true,
          index: true,
          label: 'Taproom',
        },
        {
          name: 'employmentType',
          type: 'select',
          defaultValue: 'full-time',
          options: [
            { label: 'Full-time', value: 'full-time' },
            { label: 'Part-time', value: 'part-time' },
            { label: 'Seasonal', value: 'seasonal' },
          ],
          label: 'Employment type',
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'closesOn',
          type: 'date',
          admin: {
            date: { pickerAppearance: 'dayOnly' },
            description: 'Sets the expiration date on Google Jobs.',
          },
          label: 'Application closing date',
        },
        {
          name: 'summary',
          type: 'textarea',
          admin: { rows: 2, description: 'One or two lines on the taproom page.' },
          label: 'Short listing summary',
        },
      ],
    },
    {
      name: 'descriptionRich',
      type: 'richText',
      label: 'Full job description',
      required: true,
      // Under the job page's h1, so sections start at h2.
      editor: simpleEditor(['h2', 'h3']),
      validate: validateHeadingOrder(2),
      admin: {
        description: 'Start sections with Heading 2 and subsections with Heading 3.',
      },
    },
    {
      // Plain-text copy of descriptionRich, filled by syncPlainCopy. Read by the
      // JobPosting structured data and builds from before rich text (#375).
      name: 'description',
      type: 'textarea',
      required: true,
      admin: { hidden: true },
    },
    {
      type: 'collapsible',
      label: 'Search & sharing',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'slug',
          type: 'text',
          unique: true,
          index: true,
          admin: { description: 'Auto-generated from the title if left blank.' },
          label: 'Page URL slug',
        },
        documentSeoField,
      ],
    },
    {
      // Read-only list of this opening's applications. Applications are
      // admin-only, so nobody else gets rows. A join runs on every read of a
      // job, so the public reads (lib/jobs/payload.ts, the application form)
      // pass `joins: false`.
      name: 'applications',
      type: 'join',
      collection: 'job-applications',
      on: 'job',
      defaultSort: '-createdAt',
      maxDepth: 1,
      admin: {
        condition: afterFirstSave,
        allowCreate: false,
        defaultColumns: ['name', 'status', 'email', 'phone', 'createdAt'],
      },
    },
  ],
  hooks: {
    beforeValidate: [syncPlainCopy('descriptionRich', 'description')],
    beforeChange: [
      async ({ data, req, originalDoc }) => {
        if (!data.slug?.trim() && typeof data.title === 'string' && data.title) {
          const docId = originalDoc?.id || data.id
          data.slug = await generateUniqueSlug(data.title, 'jobs', req, docId)
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, req, context }) => {
        if (context?.skipRevalidate) return doc
        const slug = await locationSlugForJob(doc.location, req)
        if (slug) revalidatePath(`/${slug}`)
        return doc
      },
    ],
  },
  labels: { singular: 'Job Opening', plural: 'Job Openings' },
}

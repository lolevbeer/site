import type { Access, CollectionConfig, Condition, Field, PayloadRequest, Where } from 'payload'
import { APIError } from 'payload'
import { revalidateTag } from 'next/cache'
import { publishKioskInvalidate } from '@/lib/ably/publish'
import { generateUniqueSlug } from './utils/generateUniqueSlug'
import { updatedByField } from './utils/updatedByField'
import { adminAccess, beerManagerAccess, beerManagerFieldAccess, hasRole } from '@/src/access/roles'
import { fetchUntappdData, type UntappdReview } from '@/src/utils/untappd'
import { logger } from '@/lib/utils/logger'
import { syncBeerReviews, type LegacyUntappdReview } from '@/src/utils/beer-reviews'
import { menuTag } from '@/lib/utils/cache'
import { documentSeoField } from '@/src/fields/seo'
import { isDraftOnlySave, isTrue } from '@/src/utils/draft-save'
import { getBaseUrl } from '@/lib/utils/get-base-url'

// New beers have no review links or previous editor. Creation assigns a
// fresh recipe number even when duplicating a beer.
const afterFirstSave: Condition = (_data, _siblings, { operation }) => operation !== 'create'

/** Round to nearest multiple (like Excel's MROUND) */
function mround(value: number, multiple: number): number {
  return Math.round(value / multiple) * multiple
}

/**
 * Find all menus containing a given beer and revalidate their CDN cache tags.
 * Called from afterChange so menu displays pick up beer edits on their next poll.
 * System lookup: reads every menu regardless of the editor's own menus access
 * (derived cache state, not something the editor is shown), inside the save's
 * transaction via `req`.
 *
 * NOTE: This must never run from an afterRead hook. Payload's admin form-state
 * requests (stale-data check, document locking, relationship population) read
 * docs through Next.js Server Actions, and calling revalidateTag inside a
 * Server Action forces the admin router to refetch — resetting the edit form.
 */
async function revalidateMenusForBeer(req: PayloadRequest, beerId: string | number): Promise<void> {
  const menus = await req.payload.find({
    collection: 'menus',
    where: { 'items.product.value': { equals: beerId } },
    pagination: false,
    depth: 0,
    // Only the url is read; skip loading every menu's items.
    select: { url: true },
    // eslint-disable-next-line no-restricted-syntax -- system: cache invalidation must find every menu listing the beer; the editor's menus read can be location-scoped (beer-manager + bartender) or empty
    overrideAccess: true,
    req,
  })
  const urls: string[] = []
  for (const menu of menus.docs) {
    if (menu.url) {
      revalidateTag(menuTag(menu.url), { expire: 0 })
      urls.push(menu.url)
    }
  }
  // One batched publish for every menu that lists the beer, not one per menu.
  if (urls.length > 0) void publishKioskInvalidate({ kind: 'menu', keys: urls })
}

/**
 * Upload field owned by the 3D label generator (labelBase/labelMetalness/
 * labelVideo). admin.readOnly is UI-only — LabelTextureGenerator and
 * LabelFill (through generate-label-files) still populate the value
 * programmatically via useField().setValue. Do NOT
 * tighten these to field-level access.update: that would make generation
 * silently stop persisting on save.
 */
const generatedUploadField = (name: string, label: string): Field => ({
  name,
  label,
  type: 'upload',
  relationTo: 'media',
  admin: { readOnly: true },
})

/**
 * Read access for beers, in three cases:
 *
 * 1. Staff who handle beer (admin, beer-manager, bartender, lead-bartender)
 *    read every beer, drafts included.
 * 2. Anyone else asking for drafts gets nothing. Payload's `draft` flag never
 *    reaches access functions, so the REST request is inspected instead:
 *    `?draft=true` (`req.query.draft`, boolean after the find handler parses
 *    it, the raw string on findByID) or a method-override body
 *    (`req.data.draft`). GraphQL rewrites `req.query.draft` unreliably, so
 *    GraphQL reads stay published-only, which is also safe in draft mode.
 *    A Local API `draft: true` leaves no trace on `req`; server code must not
 *    request drafts on a visitor's behalf. The guard is still needed with
 *    case 3: Payload's draft lookup (`replaceWithDraftIfAvailable`) only
 *    checks read access, so without it `?draft=true` on a published beer
 *    would return its unpublished edits.
 * 3. Otherwise: published beers only. Drafts never show on the public site,
 *    even when a draft beer sits on a published menu or Coming Soon; publish
 *    the beer to make it public.
 */
export const canReadBeers: Access = ({ req }) => {
  if (hasRole(req.user, ['admin', 'beer-manager', 'bartender', 'lead-bartender'])) return true

  const published: Where = { _status: { equals: 'published' } }
  if (req.payloadAPI === 'GraphQL') return published

  if (isTrue(req.query?.draft) || isTrue(req.data?.draft)) return false

  return published
}

export const Beers: CollectionConfig = {
  slug: 'beers',
  // Admin deletes go to the trash and can be restored (#368).
  trash: true,
  access: {
    read: canReadBeers,
    // Version history holds unpublished edits, so only beer managers see it.
    readVersions: beerManagerAccess,
    create: beerManagerAccess,
    update: beerManagerAccess,
    delete: adminAccess, // Beer Managers can only archive, not delete
  },
  admin: {
    group: 'Beer Catalog',
    useAsTitle: 'name',
    listSearchableFields: ['name', 'slug'],
    defaultColumns: ['name', 'style', 'abv', 'tag', 'untappd', 'draftPrice', 'fourPack', '_status'],
    components: {
      views: {
        edit: {
          versions: { Component: '@/src/components/admin/VersionsWithEditor#VersionsWithEditor' },
        },
      },
      edit: { PreviewButton: '@/src/components/admin/PreviewControls#PreviewControls' },
    },
    pagination: {
      defaultLimit: 100,
    },
    // A full URL: Payload's copy button puts this string on the clipboard. It
    // uses the origin the admin is open on, so it also works on preview
    // deployments and local dev.
    // The public page shows published beers only, so a draft-only beer 404s.
    preview: (doc, { req }) => (doc?.slug ? `${req.origin || getBaseUrl()}/beer/${doc.slug}` : ''),
  },
  versions: {
    // Publish at a set time from the admin; /api/cron/publish-scheduled runs the queue (#370).
    drafts: { schedulePublish: true },
  },
  hooks: {
    beforeOperation: [
      // The list's Synced rating cell needs the beer's Untappd URL, and a list
      // row only carries its visible columns. So a read that selects the rating
      // gets the URL too.
      ({ args }) => {
        const select = (args as { select?: Record<string, unknown> }).select
        if (select?.untappdRating !== true) return args
        return { ...args, select: { ...select, untappd: true } } as typeof args
      },
    ],
    beforeChange: [
      async ({ data, req, operation, originalDoc }) => {
        // Compute canSingle from fourPack: MROUND((fourPack/4) + 0.25, 0.25)
        if (data.fourPack && typeof data.fourPack === 'number') {
          data.canSingle = mround(data.fourPack / 4 + 0.25, 0.25)
        } else if ('fourPack' in data && !data.fourPack) {
          data.canSingle = null
        }

        // Compute halfPour from draftPrice: round(draftPrice / 2) + 1
        // Skip auto-calculation if halfPourOnly is enabled (manual override).
        // A partial update may omit the flag, so fall back to the saved value.
        const halfPourOnly = data.halfPourOnly ?? originalDoc?.halfPourOnly
        if (data.draftPrice && typeof data.draftPrice === 'number' && !halfPourOnly) {
          data.halfPour = Math.round(data.draftPrice / 2) + 1
        }

        // Auto-generate slug from name if not provided or empty
        if ((!data.slug || data.slug.trim() === '') && data.name && typeof data.name === 'string') {
          // For updates, use originalDoc.id; for creates, use data.id if available
          const docId = originalDoc?.id || data.id
          data.slug = await generateUniqueSlug(data.name, 'beers', req, docId)
        }

        // Auto-increment recipe number for new beers (always, even when cloning)
        if (operation === 'create') {
          const lastBeer = await req.payload.find({
            collection: 'beers',
            sort: '-recipe',
            limit: 1,
            trash: true, // a trashed beer keeps its recipe number
            // eslint-disable-next-line no-restricted-syntax -- system: next recipe number must count every beer, drafts included
            overrideAccess: true,
            req,
          })

          if (lastBeer.docs.length > 0 && lastBeer.docs[0].recipe) {
            data.recipe = lastBeer.docs[0].recipe + 1
          } else {
            data.recipe = 1
          }
        }

        // Validate recipe number is unique (on create or when changed)
        if (data.recipe !== undefined && data.recipe !== originalDoc?.recipe) {
          const existing = await req.payload.find({
            collection: 'beers',
            where: {
              recipe: { equals: data.recipe },
              id: { not_equals: originalDoc?.id },
            },
            limit: 1,
            trash: true, // a trashed beer keeps its recipe number
            // eslint-disable-next-line no-restricted-syntax -- system: recipe uniqueness invariant spans every beer, drafts included
            overrideAccess: true,
            req,
          })

          if (existing.docs.length > 0) {
            throw new APIError(
              `Recipe number ${data.recipe} is already in use by "${existing.docs[0].name}"`,
              400,
            )
          }
        }

        // Auto-fetch Untappd rating when URL is set or changed
        if (data.untappd && data.untappd !== originalDoc?.untappd) {
          const fetched = await fetchUntappdData(data.untappd)

          if (fetched.rating !== null) data.untappdRating = fetched.rating
          if (fetched.ratingCount !== null) data.untappdRatingCount = fetched.ratingCount

          if (fetched.positiveReviews.length > 0) {
            // Merge new reviews with existing, using URL as the dedup key
            const existing = (originalDoc?.positiveReviews as UntappdReview[]) || []
            const existingUrls = new Set(existing.map((r) => r.url).filter(Boolean))
            const newReviews = fetched.positiveReviews.filter(
              (r) => r.url && !existingUrls.has(r.url),
            )
            data.positiveReviews = [...existing, ...newReviews]
          }
        }

        return data
      },
    ],
    afterChange: [
      async ({ context, doc, previousDoc, req }) => {
        // Only normalize reviews when the legacy JSON actually changed —
        // ordinary edits (price, description, publish) skip the extra queries.
        const reviewsChanged =
          JSON.stringify(doc.positiveReviews ?? null) !==
          JSON.stringify(previousDoc?.positiveReviews ?? null)
        if (!context?.skipReviewSync && reviewsChanged && Array.isArray(doc.positiveReviews)) {
          try {
            await syncBeerReviews({
              beerId: doc.id,
              payload: req.payload,
              req,
              reviews: doc.positiveReviews as LegacyUntappdReview[],
            })
          } catch (error) {
            logger.error('Beer review normalization error:', error)
          }
        }

        // A draft-only save changes nothing public or kiosk-visible, so skip
        // the menu lookup, hard expiry and push (menus list published beers only).
        if (context?.skipRevalidate || isDraftOnlySave(doc, req)) return doc

        try {
          await revalidateMenusForBeer(req, doc.id)
        } catch (error) {
          logger.error('Beer menu revalidation error:', error)
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ context, doc, req }) => {
        if (!context?.skipRevalidate) await revalidateMenusForBeer(req, doc.id)
        return doc
      },
    ],
  },
  // Layout: unnamed tabs, rows, and collapsibles are presentational only —
  // every field below still stores at the top level of the beer document.
  // The sidebar holds identifiers (slug, recipe), search settings,
  // and the read-only updatedBy stamp.
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Details & pricing',
          fields: [
            {
              name: 'labelFill',
              type: 'ui',
              admin: {
                components: { Field: '@/src/components/admin/LabelFill#LabelFill' },
              },
            },
            {
              type: 'row',
              admin: { className: 'beer-pair' },
              fields: [
                { name: 'name', type: 'text', required: true, label: 'Beer name' },
                {
                  name: 'style',
                  type: 'relationship',
                  relationTo: 'styles',
                  required: true,
                  index: true,
                  label: 'Beer style',
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'beer-traits' },
              fields: [
                {
                  name: 'glass',
                  type: 'select',
                  required: true,
                  options: [
                    { label: 'Pint', value: 'pint' },
                    { label: 'Stein', value: 'stein' },
                    { label: 'Teku', value: 'teku' },
                    { label: 'UHA', value: 'uha' },
                  ],
                  label: 'Glassware',
                },
                {
                  name: 'abv',
                  label: 'ABV (%)',
                  type: 'number',
                  required: true,
                  min: 0,
                  max: 20,
                  admin: { step: 0.1 },
                },
                {
                  type: 'row',
                  admin: { className: 'beer-inline-check' },
                  fields: [
                    {
                      name: 'tag',
                      type: 'relationship',
                      relationTo: 'tags',
                      index: true,
                      label: 'Beer tag',
                      admin: {
                        components: { Cell: '@/src/components/admin/BeerListFillCell#TagCell' },
                      },
                    },
                    {
                      name: 'collab',
                      label: 'Collaboration beer',
                      type: 'checkbox',
                      defaultValue: false,
                    },
                  ],
                },
              ],
            },
            {
              name: 'collabBrewery',
              label: 'Collaborating brewery',
              type: 'text',
              admin: {
                condition: (data) => data?.collab === true,
                description: 'Replaces “Just Released”. Leave blank for a “Collab” badge.',
              },
            },
            {
              type: 'row',
              admin: { className: 'beer-pair' },
              fields: [
                {
                  name: 'hops',
                  type: 'text',
                  admin: { placeholder: 'e.g. Citra, Mosaic' },
                },
                {
                  name: 'upc',
                  label: 'UPC',
                  type: 'text',
                  admin: {
                    components: { afterInput: ['@/src/components/admin/UpcTier#UpcTier'] },
                  },
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'beer-pair' },
              fields: [
                {
                  name: 'draftPrice',
                  type: 'number',
                  required: true,
                  admin: {
                    placeholder: 'e.g. 7',
                    step: 0.25,
                  },
                  label: 'Full pour ($)',
                },
                {
                  type: 'row',
                  admin: { className: 'beer-inline-check' },
                  fields: [
                    {
                      name: 'halfPour',
                      type: 'number',
                      admin: {
                        description: 'Calculated from the full pour by default.',
                        step: 0.25,
                      },
                      label: 'Half pour ($)',
                    },
                    {
                      name: 'halfPourOnly',
                      type: 'checkbox',
                      defaultValue: false,
                      label: 'Half pours only',
                      admin: {
                        description: 'Hide the full price and use the half price as entered.',
                      },
                    },
                  ],
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'beer-prices' },
              fields: [
                {
                  name: 'fourPack',
                  type: 'number',
                  admin: {
                    placeholder: 'e.g. 15',
                    step: 0.25,
                  },
                  label: '4-pack ($)',
                },
                {
                  name: 'canSingle',
                  type: 'number',
                  admin: {
                    description: 'Set from the 4-pack on save.',
                    readOnly: true,
                    step: 0.01,
                  },
                  label: 'Single can ($)',
                },
                {
                  name: 'bottlePrice',
                  type: 'number',
                  admin: {
                    placeholder: 'e.g. 12',
                    step: 0.25,
                  },
                  label: 'Bottle ($)',
                },
              ],
            },
            {
              type: 'row',
              admin: { className: 'beer-inline-check' },
              fields: [
                {
                  name: 'description',
                  label: 'Public description',
                  type: 'textarea',
                  admin: { rows: 3 },
                },
                {
                  name: 'hideFromSite',
                  label: 'Hide from beer catalog',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: {
                    description: 'Hidden from the catalog and feeds, still shown on menus.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Label & images',
          fields: [
            {
              name: 'image',
              label: 'Can image',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'Upload to replace the generated can image.' },
            },
            {
              name: 'labelTextures',
              type: 'ui',
              admin: {
                components: {
                  Field: '@/src/components/admin/LabelTextureGenerator#LabelTextureGenerator',
                },
              },
            },
            {
              type: 'collapsible',
              label: 'Generated label files',
              admin: {
                initCollapsed: true,
                condition: ({ labelBase, labelMetalness, labelVideo }) =>
                  Boolean(labelBase || labelMetalness || labelVideo),
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    generatedUploadField('labelBase', '3D label texture'),
                    generatedUploadField('labelMetalness', 'Metallic mask (white is foil)'),
                  ],
                },
                generatedUploadField('labelVideo', 'Menu rotation sprite'),
              ],
            },
          ],
        },
        {
          label: 'Untappd & reviews',
          fields: [
            {
              name: 'untappdFetcher',
              type: 'ui',
              admin: {
                components: {
                  Field: '@/src/components/admin/UntappdFetcher#UntappdFetcher',
                },
              },
            },
            {
              type: 'row',
              admin: { className: 'beer-pair' },
              fields: [
                {
                  name: 'untappd',
                  type: 'text',
                  admin: {
                    placeholder: '/b/lolev-beer-lupula/123456',
                    components: { Cell: '@/src/components/admin/BeerListFillCell#UntappdCell' },
                  },
                  label: 'Untappd beer path',
                },
                {
                  name: 'topBeerDrops',
                  type: 'text',
                  label: 'Top Beer Drops URL',
                  admin: { placeholder: 'https://topbeerdrops.com/…' },
                },
              ],
            },
            {
              type: 'row',
              admin: {
                className: 'beer-rating-summary',
                condition: ({ untappd, untappdRating, untappdRatingCount }) =>
                  Boolean(untappd) || untappdRating != null || untappdRatingCount != null,
              },
              fields: [
                {
                  name: 'untappdRating',
                  type: 'number',
                  admin: {
                    readOnly: true,
                    step: 0.01,
                    // In the list, a blank rating on a beer with no Untappd URL is the same
                    // search as the URL column: picking a beer saves its URL, and the save
                    // fetches the rating. With a URL it reads "Needs more ratings".
                    components: { Cell: '@/src/components/admin/BeerListFillCell#UntappdCell' },
                  },
                  label: 'Synced rating',
                },
                {
                  name: 'untappdRatingCount',
                  type: 'number',
                  admin: { readOnly: true },
                  label: 'Rating count',
                },
              ],
            },
            {
              name: 'reviews',
              type: 'join',
              collection: 'beer-reviews',
              on: 'beer',
              defaultSort: '-reviewedAt',
              defaultLimit: 25,
              maxDepth: 1,
              admin: {
                condition: afterFirstSave,
                allowCreate: true,
                defaultColumns: ['reviewer', 'rating', 'approved', 'reviewedAt'],
              },
            },
          ],
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Identifiers',
      admin: { initCollapsed: true, position: 'sidebar' },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'slug',
              label: 'Page URL slug',
              type: 'text',
              unique: true,
              index: true,
              required: true,
              admin: { description: 'Generated from the beer name if blank.' },
            },
            {
              name: 'recipe',
              label: 'Recipe number',
              type: 'number',
              unique: true,
              admin: {
                condition: afterFirstSave,
                description: 'Assigned automatically. Change only to correct a mistake.',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'positiveReviews',
      type: 'json',
      access: {
        read: beerManagerFieldAccess,
      },
      admin: {
        hidden: true,
        description: 'Legacy review data retained temporarily for migration compatibility.',
      },
    },
    {
      type: 'collapsible',
      label: 'Search & sharing',
      admin: { initCollapsed: true, position: 'sidebar' },
      fields: [documentSeoField],
    },
    {
      ...updatedByField,
      admin: { ...updatedByField.admin, condition: afterFirstSave },
    },
  ],
}

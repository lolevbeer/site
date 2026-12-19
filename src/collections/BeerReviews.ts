import type { Access, CollectionConfig } from 'payload'
import { beerManagerAccess, hasRole } from '@/src/access/roles'
import { pruneLegacyReview } from '@/src/utils/beer-reviews'
import { revalidateBeerPageForReview } from '@/src/utils/revalidate-beer-page'
import { relationshipId } from '@/src/utils/relationship-id'
import { logger } from '@/lib/utils/logger'

const canReadBeerReviews: Access = ({ req: { user } }) => {
  if (hasRole(user, ['admin', 'beer-manager'])) return true

  return {
    approved: {
      equals: true,
    },
  }
}

export const BeerReviews: CollectionConfig = {
  slug: 'beer-reviews',
  indexes: [{ fields: ['beer', 'approved', 'reviewedAt'] }],
  labels: {
    singular: 'Beer Review',
    plural: 'Beer Reviews',
  },
  admin: {
    group: 'Beer Catalog',
    useAsTitle: 'reviewer',
    defaultColumns: ['beer', 'reviewer', 'rating', 'approved', 'reviewedAt'],
  },
  access: {
    read: canReadBeerReviews,
    create: beerManagerAccess,
    update: beerManagerAccess,
    delete: beerManagerAccess,
  },
  hooks: {
    afterChange: [
      async ({ context, doc, previousDoc, req }) => {
        if (context?.skipRevalidate) return doc
        if (previousDoc?.beer && relationshipId(previousDoc.beer) !== relationshipId(doc.beer)) {
          await revalidateBeerPageForReview(req.payload, previousDoc.beer, req)
        }
        await revalidateBeerPageForReview(req.payload, doc.beer, req)
        return doc
      },
    ],
    afterDelete: [
      async ({ context, doc, req }) => {
        // Drop the legacy copy first, otherwise the next Untappd sync that
        // touches this beer re-creates the review from `beer.positiveReviews`.
        // The prune hands back the beer it already read so the revalidation
        // below doesn't fetch the same document again.
        let beer: { id: string; slug?: string | null } | string = doc.beer
        if (!context?.skipReviewSync) {
          try {
            const pruned = await pruneLegacyReview({
              beer: doc.beer,
              payload: req.payload,
              req,
              sourceUrl: doc.sourceUrl,
            })
            if (pruned) beer = pruned
          } catch (error) {
            logger.error('Beer review legacy prune error:', error)
          }
        }

        if (context?.skipRevalidate) return doc
        await revalidateBeerPageForReview(req.payload, beer, req)
        return doc
      },
    ],
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'beer', type: 'relationship', relationTo: 'beers', required: true, index: true },
        { name: 'reviewer', type: 'text', required: true, label: 'Reviewer name' },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        {
          name: 'rating',
          type: 'number',
          required: true,
          min: 0,
          max: 5,
          admin: { step: 0.25 },
          label: 'Rating (0–5)',
        },
        {
          name: 'reviewedAt',
          type: 'date',
          index: true,
          label: 'Review date',
          admin: { date: { displayFormat: 'MMM d, yyyy' } },
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'inline-checkbox' },
      fields: [
        {
          name: 'text',
          type: 'textarea',
          required: true,
          label: 'Review text',
          admin: { rows: 3 },
        },
        {
          name: 'approved',
          label: 'Approved for public use',
          type: 'checkbox',
          required: true,
          defaultValue: true,
          index: true,
        },
      ],
    },
    {
      name: 'sourceUrl',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'Untappd review URL',
      admin: { description: 'Use the unique link to this review, not the beer page.' },
    },
    {
      type: 'collapsible',
      label: 'Import details',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'source',
              type: 'select',
              required: true,
              defaultValue: 'untappd',
              options: [{ label: 'Untappd', value: 'untappd' }],
            },
            {
              name: 'sourceDate',
              type: 'text',
              label: 'Original date text',
              admin: { description: 'For reviews without an exact date.' },
            },
          ],
        },
        { name: 'externalImageUrl', type: 'text', label: 'External image URL' },
      ],
    },
  ],
}

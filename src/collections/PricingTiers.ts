import type { CollectionConfig, NumberField } from 'payload'
import { normalizeUpc } from '@/lib/beers/tiers'
import { adminAccess, beerManagerAccess } from '@/src/access/roles'
import { applyTierPrices, previewTierPrices } from '@/src/endpoints/tier-pricing'
import { glasswareField } from '@/src/fields/glassware'
import { afterFirstSave } from './utils/afterFirstSave'
import { updatedByField } from './utils/updatedByField'

const price = (name: string, label: string): NumberField => ({
  name,
  label,
  type: 'number',
  required: true,
  min: 0.01,
  admin: { step: 0.01 },
  validate: (value) =>
    (typeof value === 'number' &&
      value > 0 &&
      Number.isFinite(value) &&
      Math.round(value * 100) / 100 === value) ||
    'Enter a positive price in dollars and cents.',
})

export const PricingTiers: CollectionConfig = {
  slug: 'pricing-tiers',
  labels: { singular: 'Pricing Tier', plural: 'Pricing Tiers' },
  admin: {
    group: 'Beer Catalog',
    useAsTitle: 'tier',
    listSearchableFields: ['upc', 'series'],
    defaultColumns: ['tier', 'series', 'upc', 'draftPrice', 'fourPack', 'glass'],
    description: 'Defaults for beers with a matching UPC. Saving a tier does not change any beers.',
    components: {
      views: {
        edit: {
          versions: { Component: '@/src/components/admin/VersionsWithEditor#VersionsWithEditor' },
        },
      },
    },
  },
  defaultSort: 'tier',
  access: {
    read: beerManagerAccess,
    readVersions: beerManagerAccess,
    create: beerManagerAccess,
    update: beerManagerAccess,
    delete: adminAccess,
  },
  versions: true,
  trash: true,
  endpoints: [
    { path: '/:id/preview-prices', method: 'get', handler: previewTierPrices },
    { path: '/:id/apply-prices', method: 'post', handler: applyTierPrices },
  ],
  fields: [
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        {
          name: 'tier',
          type: 'number',
          required: true,
          unique: true,
          min: 1,
          admin: { step: 1 },
          validate: (value: number | null | undefined) =>
            (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) ||
            'Enter a positive whole tier number.',
        },
        { name: 'series', type: 'text', admin: { placeholder: 'Optional' } },
        {
          name: 'upc',
          label: 'UPC',
          type: 'text',
          required: true,
          unique: true,
          hooks: {
            beforeValidate: [
              ({ value }) => (typeof value === 'string' ? normalizeUpc(value) : value),
            ],
          },
          validate: (value: string | null | undefined) =>
            (typeof value === 'string' && /^\d{12}$/.test(normalizeUpc(value))) ||
            'Enter a 12-digit UPC.',
        },
      ],
    },
    {
      type: 'row',
      admin: { className: 'compact-pair' },
      fields: [
        price('draftPrice', 'Full pour ($)'),
        price('fourPack', '4-pack ($)'),
        glasswareField,
      ],
    },
    {
      name: 'applyPricing',
      type: 'ui',
      admin: {
        condition: afterFirstSave,
        components: { Field: '@/src/components/admin/TierRepricing#TierRepricing' },
      },
    },
    updatedByField,
  ],
}

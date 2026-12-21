import type { CollectionConfig, Access, Field, RelationshipField, Validate, Where } from 'payload'
import { WEEKDAYS } from '@/lib/types/location'
import { LOCATION_SLUG_PATTERN, RESERVED_LOCATION_SLUGS } from '@/lib/config/locations'
import { afterFirstSave } from './utils/afterFirstSave'
import { generateUniqueSlug } from './utils/generateUniqueSlug'
import { markLinesCleanedField } from './utils/markLinesCleanedField'
import { documentSeoField } from '@/src/fields/seo'
import {
  adminAccess,
  adminFieldAccess,
  getUserLocationIds,
  isAdmin,
  hasRole,
  leadBartenderFieldAccess,
} from '@/src/access/roles'

/**
 * Allow admins full access, lead-bartenders can update their assigned locations
 */
const canUpdateLocation: Access = ({ req: { user } }) => {
  if (isAdmin(user)) return true
  if (hasRole(user, 'lead-bartender')) {
    const locationIds = getUserLocationIds(user)
    if (locationIds.length > 0) {
      return {
        id: {
          in: locationIds,
        },
      }
    }
  }
  return false
}

/**
 * Aliases must be URL slugs that no route or other location already claims;
 * otherwise /<alias>, /e/<alias>, and ?loc=<alias> would be ambiguous or dead.
 * Only aliases added in this save are checked, so an existing one never blocks
 * an unrelated save (lead bartenders can't edit this field). Location slugs and
 * aliases are public, so the check reads as the editor.
 */
const validateAliases: Validate<string[]> = async (value, { id, previousValue, req }) => {
  const previous = new Set(previousValue ?? [])
  const added = (value ?? []).filter((alias) => !previous.has(alias))
  if (added.length === 0) return true
  const malformed = added.find((alias) => !LOCATION_SLUG_PATTERN.test(alias))
  if (malformed) return `"${malformed}" must be a lowercase slug (letters, numbers, dashes).`
  const reserved = added.find((alias) => RESERVED_LOCATION_SLUGS.has(alias))
  if (reserved) return `"${reserved}" is reserved by a site page and cannot be an alias.`

  const claimed: Where = {
    or: [{ slug: { in: added } }, { aliases: { in: added } }],
  }
  const others = await req.payload.find({
    collection: 'locations',
    where: id ? { and: [{ id: { not_equals: id } }, claimed] } : claimed,
    limit: 1,
    depth: 0,
    select: { name: true, slug: true, aliases: true },
    overrideAccess: false,
    req,
  })
  const other = others.docs[0]
  if (!other) return true
  const taken = added.find((alias) => alias === other.slug || other.aliases?.includes(alias))
  return `"${taken}" is already the slug or an alias of ${other.name}.`
}

/**
 * Record the previous slug as an alias when a rename changes it, so old
 * /<slug> links redirect and /e/<slug> TV boards keep rendering. Aliases never
 * include the current slug or a reserved route slug (those would not resolve).
 */
function withPreviousSlug(
  aliases: string[] | null | undefined,
  previousSlug: string | null | undefined,
  currentSlug: string | null | undefined,
): string[] {
  const next = [...(aliases ?? [])]
  if (previousSlug && !RESERVED_LOCATION_SLUGS.has(previousSlug)) next.push(previousSlug)
  return [...new Set(next)].filter((alias) => alias !== currentSlug)
}

/**
 * One weekday's stored hours (`monday.open`, `monday.close`, instants on
 * 2000-01-01; a day without both is closed). Hidden from the form: the weekly
 * hours table (`WeeklyHoursTable`) edits all seven days in one place.
 */
const weekdayHours = (day: (typeof WEEKDAYS)[number]): Field => ({
  name: day,
  type: 'group',
  admin: { hidden: true },
  fields: [
    { name: 'open', type: 'date' },
    { name: 'close', type: 'date' },
  ],
})

export const Locations: CollectionConfig = {
  slug: 'locations',
  admin: {
    group: 'Administration',
    useAsTitle: 'name',
    defaultColumns: ['name', 'active', 'linesLastCleaned'],
  },
  access: {
    read: () => true, // Public read access
    create: adminAccess,
    update: canUpdateLocation,
    delete: adminAccess,
  },
  hooks: {
    beforeChange: [
      async ({ context, data, req, originalDoc }) => {
        // Field access gates this command; the server supplies the date so
        // lead bartenders can record today without choosing an arbitrary date.
        if (data.markLinesCleanedToday === true) {
          data.linesLastCleaned = new Date().toISOString()
          // The date shows only on /m boards. A PATCH carrying nothing else leaves
          // public pages alone; see `kioskOnly` in the revalidation plugin.
          const keys = Object.keys(req.data ?? {})
          context.kioskOnly = keys.length === 1 && keys[0] === 'markLinesCleanedToday'
        }
        delete data.markLinesCleanedToday

        // Compute slug from name — only when the name changed or no slug
        // exists yet, so unrelated saves skip the uniqueness queries.
        if (
          data.name &&
          typeof data.name === 'string' &&
          (data.name !== originalDoc?.name || !data.slug)
        ) {
          data.slug = await generateUniqueSlug(data.name, 'locations', req, originalDoc?.id, [
            'slug',
            'aliases',
          ])
        }

        const previousSlug = originalDoc?.slug
        const slugChanged = Boolean(previousSlug && data.slug && data.slug !== previousSlug)
        if (slugChanged || data.aliases) {
          data.aliases = withPreviousSlug(
            data.aliases ?? originalDoc?.aliases,
            slugChanged ? previousSlug : undefined,
            data.slug ?? previousSlug,
          )
        }

        return data
      },
    ],
  },
  fields: [
    {
      name: 'markLinesCleanedToday',
      type: 'checkbox',
      virtual: true,
      access: {
        create: leadBartenderFieldAccess,
        update: leadBartenderFieldAccess,
      },
      admin: { hidden: true },
    },
    {
      name: 'linesLastCleaned',
      type: 'date',
      label: 'Draft Lines Last Cleaned',
      access: {
        create: adminFieldAccess,
        update: adminFieldAccess,
      },
      admin: {
        position: 'sidebar',
        condition: (_data, _siblingData, { user }) => isAdmin(user),
        description: 'Admin correction: choose a date, then save this location.',
        date: {
          pickerAppearance: 'dayOnly',
          displayFormat: 'MMM d, yyyy',
        },
      },
    },
    markLinesCleanedField(afterFirstSave),
    {
      type: 'row',
      admin: { className: 'inline-checkbox' },
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          unique: true,
          access: { update: adminFieldAccess },
          label: 'Taproom name',
        },
        {
          name: 'active',
          type: 'checkbox',
          defaultValue: true,
          access: { update: adminFieldAccess },
        },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Hours & operations',
          fields: [
            {
              type: 'collapsible',
              label: 'Weekly opening hours',
              admin: { condition: (_data, _siblingData, { user }) => isAdmin(user) },
              fields: [
                ...WEEKDAYS.map(weekdayHours),
                {
                  name: 'weeklyHours',
                  type: 'ui',
                  admin: {
                    components: {
                      Field: '@/src/components/admin/WeeklyHoursTable#WeeklyHoursTable',
                    },
                  },
                },
              ],
            },
            {
              name: 'upcomingSpecialHours',
              type: 'ui',
              admin: {
                components: {
                  Field: '@/src/components/admin/UpcomingSpecialHours#UpcomingSpecialHours',
                },
              },
            },
            {
              type: 'row',
              // Menu choices are filtered by the saved location ID.
              admin: { condition: afterFirstSave },
              fields: (['draft', 'cans'] as const).map((type): RelationshipField => ({
                name: `${type}Menu`,
                label: type === 'draft' ? 'Draft Menu' : 'Cans Menu',
                type: 'relationship',
                relationTo: 'menus',
                // Avoid populating the location → menu → location cycle.
                maxDepth: 0,
                access: { update: adminFieldAccess },
                filterOptions: ({ id }) =>
                  id ? { location: { equals: id }, type: { equals: type } } : false,
                admin: {
                  description:
                    'Published menu on the homepage and /<location> page. Leave blank to hide it.',
                },
              })),
            },
          ],
        },
        {
          label: 'Visitor information',
          fields: [
            {
              name: 'basicInfo',
              type: 'group',
              label: 'Contact Information',
              admin: { hideGutter: true },
              access: {
                update: adminFieldAccess,
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'phone',
                      type: 'text',
                      label: 'Public phone',
                    },
                    {
                      name: 'email',
                      type: 'email',
                      label: 'Public email',
                    },
                  ],
                },
              ],
            },
            {
              type: 'collapsible',
              label: 'Address & map',
              fields: [
                {
                  name: 'address',
                  type: 'group',
                  label: false,
                  admin: { hideGutter: true },
                  access: {
                    update: adminFieldAccess,
                  },
                  fields: [
                    {
                      type: 'row',
                      fields: [
                        { name: 'street', type: 'text' },
                        { name: 'city', type: 'text' },
                      ],
                    },
                    {
                      type: 'row',
                      admin: { className: 'compact-pair' },
                      fields: [
                        { name: 'state', type: 'text' },
                        { name: 'zip', type: 'text', label: 'Postal code' },
                      ],
                    },
                    {
                      name: 'directionsUrl',
                      type: 'text',
                      label: 'Directions URL',
                      admin: {
                        description:
                          'Google Maps or custom directions link. The map below previews its destination.',
                        components: {
                          afterInput: ['@/src/components/admin/DirectionsUrlMap#DirectionsUrlMap'],
                        },
                      },
                    },
                    {
                      type: 'collapsible',
                      label: 'Google hours sync',
                      admin: { initCollapsed: true },
                      fields: [
                        {
                          name: 'googlePlaceId',
                          type: 'text',
                          label: 'Google place ID',
                          admin: {
                            description:
                              'Enables a nightly Google hours check; differences add Special Hours. Find the ID (starts with "ChIJ") at developers.google.com/maps/documentation/places/web-service/place-id. A green name and address below confirm the listing.',
                            components: {
                              afterInput: [
                                '@/src/components/admin/GooglePlaceIdCheck#GooglePlaceIdCheck',
                              ],
                            },
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  name: 'coordinates',
                  type: 'point',
                  label: 'Map coordinates',
                  access: {
                    update: adminFieldAccess,
                  },
                  admin: {
                    description:
                      'Site map position: longitude, latitude (e.g. -79.960098, 40.465372).',
                  },
                },
                {
                  // A point field draws afterInput under both of its inputs, so the check sits below it.
                  name: 'coordinatesCheck',
                  type: 'ui',
                  admin: {
                    components: {
                      Field: '@/src/components/admin/CoordinatesCheck#CoordinatesCheck',
                    },
                  },
                },
                {
                  name: 'timezone',
                  type: 'select',
                  defaultValue: 'America/New_York',
                  options: [
                    { label: 'Eastern Time (EST/EDT)', value: 'America/New_York' },
                    { label: 'Central Time (CST/CDT)', value: 'America/Chicago' },
                    { label: 'Mountain Time (MST/MDT)', value: 'America/Denver' },
                    { label: 'Pacific Time (PST/PDT)', value: 'America/Los_Angeles' },
                  ],
                  access: {
                    update: adminFieldAccess,
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Images & website',
          fields: [
            {
              name: 'intro',
              type: 'textarea',
              label: 'Location introduction',
              access: {
                update: adminFieldAccess,
              },
              admin: {
                rows: 3,
                description: 'Shown under the public location heading. Leave blank to omit.',
              },
            },
            {
              name: 'images',
              type: 'group',
              label: 'Location Images',
              admin: { hideGutter: true },
              access: {
                update: adminFieldAccess,
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'card',
                      type: 'upload',
                      relationTo: 'media',
                      admin: {
                        description: 'Location cards; recommended: 800x600px.',
                      },
                      label: 'Location card image',
                    },
                    {
                      name: 'hero',
                      type: 'upload',
                      relationTo: 'media',
                      admin: {
                        description: 'Page banner; recommended: 1920x1080px.',
                      },
                      label: 'Location banner image',
                    },
                  ],
                },
              ],
            },
            {
              type: 'collapsible',
              label: 'Page URLs',
              admin: { initCollapsed: true },
              fields: [
                {
                  name: 'slug',
                  type: 'text',
                  // Hand-set slugs (REST/Local API) skip the generator; the slug is a redirect target.
                  validate: (value: string | null | undefined) =>
                    !value ||
                    LOCATION_SLUG_PATTERN.test(value) ||
                    'Slug must be lowercase letters, numbers, and dashes.',
                  admin: {
                    description: 'Auto-generated from name (lowercase, spaces to dashes)',
                    readOnly: true,
                  },
                  label: 'Page URL slug',
                },
                {
                  name: 'aliases',
                  type: 'text',
                  hasMany: true,
                  access: {
                    update: adminFieldAccess,
                  },
                  validate: validateAliases,
                  admin: {
                    description:
                      'Former slugs. /<alias> redirects to the current page and /e/<alias> still shows ' +
                      'the events board. A rename adds the old slug automatically. Browsers cache the ' +
                      'redirect, so a deleted alias can keep sending past visitors here; avoid reusing it ' +
                      "as another location's slug.",
                  },
                  label: 'Previous URL slugs',
                },
              ],
            },
            {
              type: 'collapsible',
              label: 'Search & sharing',
              admin: { initCollapsed: true },
              fields: [documentSeoField],
            },
          ],
        },
      ],
    },
  ],
}

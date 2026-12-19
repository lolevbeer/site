import type { CollectionConfig } from 'payload'
import { APIError } from 'payload'
import {
  adminAccess,
  adminFieldAccess,
  adminOrSelfAccess,
  adminOrSelfFieldAccess,
  authenticatedAccess,
  hasRole,
  isAdmin,
  leadBartenderAccess,
  leadBartenderFieldAccess,
} from '@/src/access/roles'
import { relationshipIds } from '@/src/utils/relationship-id'
import { buildPasswordResetMessage } from '@/src/utils/slack'
import { getBaseUrl } from '@/lib/utils/get-base-url'
import { slackApi } from '@/src/utils/slack-api'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    // 7 days in seconds (7 * 24 * 60 * 60)
    tokenExpiration: 604800,
    forgotPassword: {
      // Two channels: DM the link over Slack with the same message
      // `/lolevbeer password` sends (see README), and return it as the email
      // body (Resend when RESEND_API_KEY is set, else Payload's console logger).
      generateEmailHTML: async ({ token, user } = {}) => {
        if (token && user?.slackUserId) {
          // Text only: the builder's response_type is for slash-command replies.
          await slackApi('chat.postMessage', {
            channel: user.slackUserId,
            text: buildPasswordResetMessage(token).text,
          })
        }
        const link = `${getBaseUrl()}/admin/reset/${token}`
        return `<p>Set a new Lolev admin password: <a href="${link}">${link}</a></p><p>The link expires in 1 hour and works once. Didn't ask for this? Ignore this email.</p>`
      },
    },
  },
  admin: {
    group: 'Administration',
    useAsTitle: 'email',
    defaultColumns: ['name', 'email'],
  },
  access: {
    // Every signed-in user can see who other staff are (name and email), so
    // relationships such as Beers/Menus `updatedBy` show a name, not an ID.
    // Roles, locations, and Slack IDs stay admin-or-self at the field level.
    read: authenticatedAccess,
    create: leadBartenderAccess,
    update: adminOrSelfAccess,
    delete: adminAccess,
    admin: ({ req: { user } }) => Boolean(user), // Must be logged in to access admin
  },
  hooks: {
    beforeChange: [
      ({ data, req, operation }) => {
        if (operation !== 'create') return data
        if (isAdmin(req.user)) return data
        if (!hasRole(req.user, 'lead-bartender')) return data

        // Lead bartenders can only create users with 'bartender' role
        const roles: string[] = data.roles || []
        const onlyBartenderRole = roles.length > 0 && roles.every((role) => role === 'bartender')

        if (!onlyBartenderRole) {
          throw new APIError('Lead Bartenders can only create users with the Bartender role', 403)
        }

        // A lead bartender may scope the new bartender, but only to locations
        // they are themselves assigned to — menu access is location-scoped, so
        // an unchecked assignment would hand out access they don't have.
        const granted = relationshipIds(data.locations)
        if (granted === null) {
          throw new APIError('Locations must be a list of location IDs', 400)
        }
        if (granted.length === 0) return data

        // Fail closed: an unreadable own-locations value grants nothing.
        const own = new Set(relationshipIds(req.user?.locations) ?? [])
        if (granted.some((id) => !own.has(id))) {
          throw new APIError(
            'Lead Bartenders can only assign locations they are assigned to themselves',
            403,
          )
        }
        data.locations = granted
        return data
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Staff name',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'roles',
          label: 'Staff roles',
          type: 'select',
          hasMany: true,
          required: true,
          defaultValue: ['bartender'],
          options: [
            { label: 'Admin', value: 'admin' },
            { label: 'Event Manager', value: 'event-manager' },
            { label: 'Beer Manager', value: 'beer-manager' },
            { label: 'Food Manager', value: 'food-manager' },
            { label: 'Lead Bartender', value: 'lead-bartender' },
            { label: 'Bartender', value: 'bartender' },
          ],
          admin: {
            description:
              'Lead bartenders can invite bartenders. Only admins can change existing roles.',
          },
          access: {
            read: adminOrSelfFieldAccess,
            create: leadBartenderFieldAccess,
            update: adminFieldAccess,
          },
        },
        {
          name: 'locations',
          label: 'Assigned taprooms',
          type: 'relationship',
          relationTo: 'locations',
          hasMany: true,
          access: {
            read: adminOrSelfFieldAccess,
            create: leadBartenderFieldAccess,
            update: adminFieldAccess,
          },
          admin: {
            description: 'Bartenders can access menu drafts only at assigned taprooms.',
            condition: (data) =>
              data?.roles?.includes('bartender') || data?.roles?.includes('lead-bartender'),
          },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Slack account linking',
      admin: { initCollapsed: true },
      fields: [
        {
          // Links a Slack account to this user so the /lolevbeer bot can act as
          // them (see src/app/api/slack/route.ts). Claimed automatically the first
          // time a Slack profile email matches this user's email; set it by hand
          // when the two differ. Unique so two users can't map to one Slack account.
          name: 'slackUserId',
          type: 'text',
          unique: true,
          index: true,
          admin: {
            placeholder: 'e.g. U01ABCDEF',
            description: 'Set manually only if the Slack and sign-in emails differ.',
          },
          access: {
            read: adminOrSelfFieldAccess,
            // Self-claim is a system write (overrideAccess); only admins may
            // retarget an existing mapping, which would hand over this account.
            update: adminFieldAccess,
          },
          label: 'Slack member ID',
        },
      ],
    },
  ],
  labels: { singular: 'User', plural: 'Users' },
}

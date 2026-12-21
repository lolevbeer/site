/**
 * Shared `updatedBy` ("Last edited by") field for versioned collections
 * (Beers, Menus).
 *
 * Payload versions record when a revision was saved but not who saved it.
 * A version is a snapshot of the document's fields, so stamping the signed-in
 * editor onto the document on every save makes each revision carry the last
 * person who edited it. Saves with no signed-in user (the nightly Untappd
 * sync, scripts) keep the previous person, so the sidebar keeps naming the
 * last human editor. Revisions saved before this field existed name no one.
 */

import type { Field } from 'payload'
import { authenticatedFieldAccess } from '@/src/access/roles'
import { afterFirstSave } from './afterFirstSave'

export const updatedByField = {
  name: 'updatedBy',
  type: 'relationship',
  relationTo: 'users',
  // Reads return the user ID only; the admin sidebar, version compare view, and
  // versions list (VersionsWithEditor) look up the editor themselves (Users are readable by every
  // signed-in user for this), so populating it would be wasted work.
  maxDepth: 0,
  // Published beers and menus are public; don't expose staff user IDs.
  access: { read: authenticatedFieldAccess },
  label: 'Last edited by',
  admin: {
    position: 'sidebar',
    readOnly: true,
    condition: afterFirstSave,
    description: 'Automatic updates keep the last human editor.',
  },
  hooks: {
    // Saves with no signed-in user (the nightly Untappd sync, scripts) keep the previous person.
    beforeChange: [({ req, value }) => req.user?.id ?? value],
  },
} satisfies Field

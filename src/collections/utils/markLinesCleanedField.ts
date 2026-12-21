/**
 * Shared definition of the "Mark Lines Cleaned" sidebar button.
 *
 * Both the Locations and Menus collections surface the same admin UI field
 * pointing at the same React component, and both gate it on the same roles;
 * only the extra visibility rule differs (saved locations or draft menus).
 * Keeping one definition here stops the two copies from drifting — in
 * particular so the role gate can never be tightened in one place and left
 * open in the other.
 */

import type { Condition, UIField } from 'payload'
import { hasRole, LEAD_BARTENDER_ROLES } from '@/src/access/roles'

export function markLinesCleanedField(showFor: Condition): UIField {
  return {
    name: 'markLinesCleanedButton',
    type: 'ui',
    admin: {
      position: 'sidebar',
      condition: (data, siblings, context) =>
        hasRole(context.user, LEAD_BARTENDER_ROLES) && showFor(data, siblings, context),
      components: {
        Field: '@/src/components/admin/MarkLinesCleanedButton#MarkLinesCleanedButton',
      },
    },
  }
}

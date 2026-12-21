/**
 * Default admin dashboard per role, used by `admin.dashboard.defaultLayout` in
 * src/payload.config.ts. Office roles (admin, managers) get the full dashboard:
 * Needs attention, Inbox, menu targets, Recents & pinned and one schedule per
 * location. Bartenders and lead bartenders get only their assigned locations:
 * Needs attention (which switches between those locations itself), each of
 * their menus' items, and their schedules.
 *
 * Payload applies this only to people with no saved dashboard (or after a
 * reset), so changing it never rearranges anyone's existing layout. Callers
 * pass locations and menus already read as the signed-in user.
 */
import type { WidgetWidth } from 'payload'
import { getUserLocationIds, hasRole } from '@/src/access/roles'
import type { User } from '@/src/payload-types'
import { relationshipId } from '@/src/utils/relationship-id'

export type DashboardWidget = {
  widgetSlug: string
  width: WidgetWidth
  data?: Record<string, string>
}

type LayoutInput = {
  user: User | null | undefined
  locations: { id: string }[]
  menus: { id: string; location?: string | { id: string } | null }[]
}

export function defaultDashboardLayout({ user, locations, menus }: LayoutInput): DashboardWidget[] {
  const bartenderOnly =
    hasRole(user, ['bartender', 'lead-bartender']) &&
    !hasRole(user, ['admin', 'event-manager', 'beer-manager', 'food-manager'])

  const assigned = bartenderOnly ? new Set(getUserLocationIds(user)) : null
  const taprooms = assigned ? locations.filter(({ id }) => assigned.has(id)) : locations
  const schedules = taprooms.map(({ id }, index): DashboardWidget => ({
    widgetSlug: 'schedule-heatmap',
    width: index % 2 === 0 && index === taprooms.length - 1 ? 'full' : 'medium',
    data: { location: id },
  }))

  if (!assigned) {
    return [
      { widgetSlug: 'needs-attention', width: 'medium' },
      { widgetSlug: 'inbox', width: 'medium' },
      ...(menus.length ? [{ widgetSlug: 'menu-target-history', width: 'medium' } as const] : []),
      { widgetSlug: 'activity', width: menus.length ? 'medium' : 'full' },
      ...schedules,
    ]
  }

  const assignedMenus = menus.filter(
    ({ location }) => location && assigned.has(relationshipId(location)),
  )
  return [
    // Pair the first menu with attention when it would otherwise leave a half-row.
    { widgetSlug: 'needs-attention', width: assignedMenus.length % 2 ? 'medium' : 'full' },
    ...assignedMenus.map(({ id }): DashboardWidget => ({
      widgetSlug: 'menu-items',
      width: 'medium',
      data: { menu: id },
    })),
    ...schedules,
  ]
}

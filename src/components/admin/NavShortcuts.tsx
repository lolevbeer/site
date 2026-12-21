'use client'

import { Link, useAuth, useConfig, usePathname } from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'

import { isAdmin } from '@/src/access/roles'
import type { User } from '@/src/payload-types'

export function NavShortcuts() {
  const adminRoute = useConfig().config.routes.admin
  const { user } = useAuth<User>()
  const pathname = usePathname()

  function shortcut(label: string, path: '' | '/sync') {
    const href = formatAdminURL({ adminRoute, path })
    const active = pathname === href
    return (
      <Link
        aria-current={active ? 'page' : undefined}
        className={`nav__link${active ? ' nav__link--selected' : ''}`}
        href={href}
        id={`nav-${label.toLowerCase()}`}
        prefetch={false}
      >
        <span className="nav__link-label">{label}</span>
      </Link>
    )
  }

  return (
    <div className="nav-shortcuts">
      {shortcut('Dashboard', '')}
      {isAdmin(user) && shortcut('Sync', '/sync')}
    </div>
  )
}

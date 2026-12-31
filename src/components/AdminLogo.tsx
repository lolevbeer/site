'use client'

import { LogoSVG } from '@/components/ui/logo-svg'

export function AdminLogo() {
  return (
    <a
      href="/"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '4px 0',
        textDecoration: 'none',
        color: 'inherit',
      }}
    >
      <LogoSVG
        width={28}
        height={30}
        title="Lolev Beer"
        style={{ fill: 'currentColor', flexShrink: 0 }}
      />
      <span style={{ fontWeight: 600, fontSize: '16px', whiteSpace: 'nowrap' }}>Lolev Beer</span>
    </a>
  )
}

export function AdminIcon() {
  return (
    <LogoSVG width={24} height={26} title="Lolev Beer" style={{ fill: 'currentColor' }} />
  )
}

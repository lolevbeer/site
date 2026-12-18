'use client'

/**
 * Under a beer's "UPC" field: names the price tier the typed UPC belongs to
 * (with its draft and 4-pack prices), or says no tier uses it. A miss is a
 * plain note, not an error: older beers legitimately carry other UPCs.
 */

import { useField } from '@payloadcms/ui'
import { tierForUpc, tierLabel } from '@/lib/beers/tiers'
import { formatPrice } from '@/lib/utils/formatters'

const NOTE = { margin: '4px 0 0' }

export function UpcTier({ path }: { path: string }) {
  const { value } = useField<string>({ path })
  if (!value?.trim()) return null

  const tier = tierForUpc(value)
  return (
    <p role="status" style={NOTE}>
      {tier
        ? `${tierLabel(tier)} · ${formatPrice(tier.draftPrice)} draft · ${formatPrice(tier.fourPack)} 4-pack`
        : 'No price tier uses this UPC'}
    </p>
  )
}

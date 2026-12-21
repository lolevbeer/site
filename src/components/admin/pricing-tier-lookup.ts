'use client'

import type { SanitizedDocumentPermissions } from 'payload'
import { normalizeUpc, type Tier } from '@/lib/beers/tiers'

export type TierLookup = Tier | null | 'lookup-failed'

/** Payload applies collection access using the editor's existing session. No
 * cache: a changed tier must be reflected by the next UPC edit or label pick. */
export async function findPricingTier(upc?: string | null): Promise<TierLookup> {
  const normalized = normalizeUpc(upc)
  if (!/^\d{12}$/.test(normalized)) return null
  try {
    const query = new URLSearchParams({
      'where[upc][equals]': normalized,
      depth: '0',
      limit: '1',
    })
    const response = await fetch(`/api/pricing-tiers?${query}`, {
      credentials: 'include',
      cache: 'no-store',
    })
    if (!response.ok) return 'lookup-failed'
    const { docs } = (await response.json()) as { docs: Tier[] }
    return docs[0] ?? null
  } catch {
    return 'lookup-failed'
  }
}

/** Sanitized Payload permissions use `true` for a wholly writable tree and
 * omit the operation on a denied field. Only document-editor fields are used. */
export function canEditBeerField(
  permissions: SanitizedDocumentPermissions | undefined,
  path: string,
  existing: boolean,
): boolean {
  const fields = permissions?.fields
  if (!fields || fields === true) return true
  const field = fields[path]
  if (field === true) return true
  if (field) return field[existing ? 'update' : 'create'] === true
  return Object.keys(fields).length === 0
}

interface FormLookup {
  revision: number
  labelUpc?: string
}

const lookups = new WeakMap<object, FormLookup>()

export function tierLookupRevision(form: object): number {
  return lookups.get(form)?.revision ?? 0
}

/** A newer UPC edit or label pick supersedes pending automatic fills. A tab
 * remount only displays the tier, so it does not claim a new revision. */
export function invalidateTierAutofill(form: object): void {
  lookups.set(form, { revision: tierLookupRevision(form) + 1 })
}

export function markLabelUpc(form: object, upc: string): void {
  lookups.set(form, { revision: tierLookupRevision(form) + 1, labelUpc: upc })
}

export function consumeLabelUpc(form: object, upc: string | undefined): boolean {
  const lookup = lookups.get(form)
  if (!lookup?.labelUpc) return false
  const fromLabel = lookup.labelUpc === upc
  delete lookup.labelUpc
  return fromLabel
}

import type { Payload } from 'payload'
import type { Distributor, User } from '@/src/payload-types'
import {
  distributorImportPatch,
  type DistributorImportFields,
  type DistributorImportPatch,
} from './import-patch'
import { applyExistingDistributorPatch } from './upsert-existing'

type ImportRow = DistributorImportFields & { name: string; address: string }
type Geocode = Parameters<typeof applyExistingDistributorPatch>[0]['geocode']

type SaveResult =
  | { action: 'skipped' }
  | {
      action: 'imported' | 'updated'
      changed?: string
      warning?: string
      doc?: Distributor
      patch?: DistributorImportPatch
    }
  | { action: 'error'; reason: 'ambiguous'; count: number }
  | { action: 'error'; reason: 'geocode' }

/** Shared matching, preview and persistence rules for both distributor sources. */
export async function saveDistributorImportRow({
  payload,
  user,
  row,
  matches,
  dryRun = false,
  location,
  suppliedLocation,
  geocode,
  onWrite,
}: {
  payload: Payload
  user: User
  row: ImportRow
  matches: Distributor[]
  dryRun?: boolean
  location?: [number, number]
  suppliedLocation?: [number, number]
  geocode: Geocode
  onWrite: () => void
}): Promise<SaveResult> {
  if (matches.length > 1) return { action: 'error', reason: 'ambiguous', count: matches.length }

  const { name, ...fields } = row
  if (matches.length === 1) {
    const current = matches[0]
    let patch = distributorImportPatch(current, fields)
    if (suppliedLocation && suppliedLocation.join() !== current.location?.join()) {
      patch = { ...patch, location: suppliedLocation }
    }
    if (!patch) return { action: 'skipped' }
    const changed = Object.keys(patch).join(', ')
    if (dryRun) return { action: 'updated', changed }
    const result = await applyExistingDistributorPatch({
      payload,
      user,
      current,
      patch,
      name,
      geocode: location ? async () => location : geocode,
    })
    onWrite()
    return { action: 'updated', changed, warning: result.warning, patch }
  }

  if (dryRun) return { action: 'imported' }
  const pin = location ?? (await geocode(fields))
  if (!pin) return { action: 'error', reason: 'geocode' }
  const doc = await payload.create({
    collection: 'distributors',
    data: { ...fields, name, location: pin, active: fields.active ?? true },
    overrideAccess: false,
    user,
    context: { skipRevalidate: true },
  })
  onWrite()
  return { action: 'imported', doc }
}

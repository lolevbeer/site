'use client'

/** Names the current UPC's tier. Only an editor changing the UPC applies its
 * prices and glass; loading a beer or remounting its tab never does. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  useAuth,
  useDocumentInfo,
  useField,
  useForm,
  useFormModified,
  useOperation,
} from '@payloadcms/ui'
import { tierLabel } from '@/lib/beers/tiers'
import { formatPrice } from '@/lib/utils/formatters'
import {
  canEditBeerField,
  consumeLabelUpc,
  findPricingTier,
  invalidateTierAutofill,
  tierLookupRevision,
  type TierLookup,
} from './pricing-tier-lookup'

const NOTE = { margin: '4px 0 0' }
const TARGETS = ['draftPrice', 'fourPack', 'glass'] as const

type Props = { path: string; readOnly?: boolean }

export function UpcTier({ path, readOnly }: Props) {
  const upc = useField<string>({ path })
  const draftPrice = useField<number>({ path: 'draftPrice' })
  const fourPack = useField<number>({ path: 'fourPack' })
  const glass = useField<string>({ path: 'glass' })
  const override = useField<boolean>({ path: 'overrideTierPricing' })
  const { dispatchFields: form, getField, disabled, initializing } = useForm()
  const { hasSavePermission, id, docPermissions } = useDocumentInfo()
  // Bartenders can open beers without access to the pricing catalog.
  const canReadTiers = Boolean(useAuth().permissions?.collections?.['pricing-tiers']?.read)
  const modified = useFormModified()
  const operation = useOperation()
  const bulkEdit = id === null && operation === 'update'
  const locked = Boolean(
    !canReadTiers ||
    readOnly ||
    upc.disabled ||
    disabled ||
    hasSavePermission === false ||
    bulkEdit,
  )
  const fields = { draftPrice, fourPack, glass }
  const current = {
    form,
    path,
    locked,
    fields,
    override: override.value,
    docPermissions,
    id,
    initializing,
    fieldInitializing: upc.formInitializing,
    modified,
    getField,
  }
  const latest = useRef(current)
  useLayoutEffect(() => {
    latest.current = current
  })
  const previous = useRef({ form, path, value: upc.value })
  const [result, setResult] = useState<{ upc: string; tier: TierLookup } | null>(null)

  useEffect(() => {
    const changed =
      previous.current.form === form &&
      previous.current.path === path &&
      previous.current.value !== upc.value
    previous.current = { form, path, value: upc.value }
    const fromLabel = consumeLabelUpc(form, upc.value)
    if (changed && !fromLabel) invalidateTierAutofill(form)
    const state = latest.current
    const getField = state.getField
    const apply =
      changed &&
      !fromLabel &&
      !state.locked &&
      !state.initializing &&
      !state.fieldInitializing &&
      state.modified
    const value = upc.value
    if (!canReadTiers || !value?.trim()) return

    const before = Object.fromEntries(TARGETS.map((target) => [target, getField(target)?.value]))
    const revision = tierLookupRevision(form)
    let visible = true
    void findPricingTier(value).then((tier) => {
      if (visible) setResult({ upc: value, tier })
      if (
        !apply ||
        !tier ||
        tier === 'lookup-failed' ||
        latest.current.locked ||
        latest.current.form !== form ||
        latest.current.path !== path ||
        revision !== tierLookupRevision(form)
      )
        return
      if (getField(path)?.value !== value) return
      for (const target of TARGETS) {
        const field = latest.current.fields[target]
        const canWrite = canEditBeerField(
          latest.current.docPermissions,
          target,
          Boolean(latest.current.id),
        )
        const current = getField(target)
        if (field.disabled || !canWrite || !current || current.passesCondition === false) continue
        if (
          target !== 'glass' &&
          (latest.current.override || getField('overrideTierPricing')?.value === true)
        )
          continue
        if (current.value === before[target] && before[target] !== tier[target]) {
          field.setValue(tier[target])
        }
      }
    })
    // An editor's pending change can finish on another tab. Only the display
    // unmounts; the form, its live values and the revision guard remain.
    return () => {
      visible = false
    }
  }, [canReadTiers, form, path, upc.value])

  if (!canReadTiers || !upc.value?.trim()) return null
  let message = 'Looking up price tier…'
  if (result?.upc === upc.value) {
    const { tier } = result
    if (tier === 'lookup-failed')
      message = "Couldn't load the price tier. Prices and glassware were not changed."
    else if (!tier) message = 'No price tier uses this UPC'
    else
      message = `${tierLabel(tier)} · ${formatPrice(tier.draftPrice)} draft · ${formatPrice(tier.fourPack)} 4-pack`
  }
  return (
    <p role="status" style={NOTE}>
      {message}
    </p>
  )
}

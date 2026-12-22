'use client'

import { useState } from 'react'
import {
  Banner,
  Button,
  CheckboxInput,
  ConfirmationModal,
  useDocumentInfo,
  useFormModified,
  useModal,
} from '@payloadcms/ui'
import { formatPrice } from '@/lib/utils/formatters'
import type { TierPreview } from '@/src/endpoints/tier-pricing'

export function TierRepricing() {
  const { id, hasSavePermission, isTrashed, documentIsLocked, isStale } = useDocumentInfo()
  const modified = useFormModified()
  if (!id || !hasSavePermission || isTrashed || documentIsLocked) return null
  if (isStale || modified) {
    return <p>{isStale ? 'Reload the tier' : 'Save the tier'} before previewing beer prices.</p>
  }
  // Changing the form or switching documents discards the previous selection.
  return <BeerPrices key={id} id={id} />
}

function priceChange(current: number | null | undefined, target: number) {
  if (current === target) return formatPrice(target)
  return `${current == null ? 'Not set' : formatPrice(current)} → ${formatPrice(target)}`
}

function BeerPrices({ id }: { id: string | number }) {
  const { openModal } = useModal()
  const modalSlug = `apply-prices-${id}`
  const base = `/api/pricing-tiers/${id}`
  const [preview, setPreview] = useState<TierPreview>()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [updated, setUpdated] = useState(0)

  async function load() {
    setBusy(true)
    setError('')
    setUpdated(0)
    setPreview(undefined)
    setSelected([])
    try {
      const response = await fetch(`${base}/preview-prices`, { cache: 'no-store' })
      if (!response.ok) throw new Error()
      setPreview(await response.json())
    } catch {
      setError('Could not preview beer prices. Reload the tier and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    if (!preview || !selected.length) return
    setBusy(true)
    try {
      const response = await fetch(`${base}/apply-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tierUpdatedAt: preview.tier.updatedAt,
          beers: preview.beers
            .filter((beer) => selected.includes(beer.id))
            .map(({ id, updatedAt }) => ({ id, updatedAt })),
        }),
      })
      if (response.status === 409) {
        setError('The tier or a selected beer changed. Preview prices again.')
      } else if (!response.ok) {
        setError('Could not update prices. Check for locked beers and preview again.')
      } else {
        setUpdated((await response.json()).updated)
      }
    } catch {
      setError('Could not confirm the update. Preview again to check the current prices.')
    } finally {
      setPreview(undefined)
      setSelected([])
      setBusy(false)
    }
  }

  return (
    <section className="tier-repricing" aria-label="Existing beers">
      <div className="tier-repricing__actions">
        <h3>Existing beers</h3>
        <Button buttonStyle="secondary" margin={false} onClick={load} disabled={busy}>
          {preview ? 'Refresh preview' : 'Preview price changes'}
        </Button>
      </div>
      <p>Saving a tier only changes defaults. Choose which matching beers to update.</p>
      {error && <Banner type="danger">{error}</Banner>}
      {updated > 0 && (
        <Banner type="success">
          Updated {updated} {updated === 1 ? 'beer' : 'beers'}.
        </Banner>
      )}
      {preview &&
        (preview.beers.length === 0 ? (
          <p>No beers match UPC {preview.tier.upc}.</p>
        ) : (
          <>
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Beer</th>
                    <th>Full pour</th>
                    <th>4-pack</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.beers.map((beer) => {
                    const name = `${beer.name || 'Untitled'}${beer.draft ? ' (draft)' : ''}`
                    return (
                      <tr key={beer.id}>
                        <td>
                          {beer.skip ? (
                            `${name} · ${beer.skip}`
                          ) : (
                            <CheckboxInput
                              id={`price-${beer.id}`}
                              label={name}
                              aria-label={name}
                              checked={selected.includes(beer.id)}
                              readOnly={busy}
                              onToggle={({ target }) =>
                                setSelected((ids) =>
                                  target.checked
                                    ? [...ids, beer.id]
                                    : ids.filter((id) => id !== beer.id),
                                )
                              }
                            />
                          )}
                        </td>
                        <td>
                          {beer.skip
                            ? formatPrice(beer.draftPrice) || '—'
                            : priceChange(beer.draftPrice, preview.tier.draftPrice)}
                        </td>
                        <td>
                          {beer.skip
                            ? formatPrice(beer.fourPack ?? undefined) || '—'
                            : priceChange(beer.fourPack, preview.tier.fourPack)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p>
              Drafts stay drafts. Single cans and automatic half pours recalculate. Glassware and
              menu overrides stay unchanged.
            </p>
            <Button
              margin={false}
              disabled={busy || !selected.length}
              onClick={() => openModal(modalSlug)}
            >
              Apply prices to selected beers ({selected.length})
            </Button>
            <ConfirmationModal
              modalSlug={modalSlug}
              heading={`Update ${selected.length} ${selected.length === 1 ? 'beer' : 'beers'}?`}
              body={`Set full pours to ${formatPrice(preview.tier.draftPrice)} and 4-packs to ${formatPrice(preview.tier.fourPack)}. Published beers change immediately.`}
              confirmLabel="Apply prices"
              confirmingLabel="Updating…"
              onConfirm={apply}
            />
          </>
        ))}
    </section>
  )
}

'use client'

/**
 * Admin field at the top of the beer editor's Details tab: "Fill from label".
 * The editor picks a Label Lab `.label` file; the field reads it (see
 * lib/beers/label-file), sets the beer form's name, ABV, style, hops, UPC and
 * the UPC's tier prices and glass, and lists what changed and what it could not
 * use. It only sets form values, never saves, so the editor reviews and saves.
 * The style is matched by name through the REST API, as the signed-in editor;
 * if that lookup fails the rest still fills and the style is left alone.
 * Renders nothing for a viewer who cannot save the beer.
 */
import { useId, useRef, useState, type ChangeEvent } from 'react'
import { Banner, FieldDescription, FieldLabel, useDocumentInfo, useField } from '@payloadcms/ui'
import {
  planLabelFill,
  readLabelFile,
  type FieldChange,
  type FillPath,
} from '@/lib/beers/label-file'

type Style = { id: string; name: string }

/**
 * The style named `name` (case-insensitive), null when none matches, or
 * 'lookup-failed'. `like` matches substrings, so short names can have many
 * hits; `limit=0` (no limit) keeps the exact match from falling off the page.
 */
async function findStyle(name: string): Promise<Style | null | 'lookup-failed'> {
  try {
    const query = `where[name][like]=${encodeURIComponent(name)}&depth=0&limit=0`
    const res = await fetch(`/api/styles?${query}`, { credentials: 'include' })
    if (!res.ok) return 'lookup-failed'
    const { docs } = (await res.json()) as { docs: Style[] }
    return docs.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? null
  } catch {
    return 'lookup-failed'
  }
}

export function LabelFill() {
  const inputId = useId()
  const { hasSavePermission } = useDocumentInfo()
  const fields = {
    name: useField<string>({ path: 'name' }),
    abv: useField<number>({ path: 'abv' }),
    style: useField<string>({ path: 'style' }),
    hops: useField<string>({ path: 'hops' }),
    upc: useField<string>({ path: 'upc' }),
    draftPrice: useField<number>({ path: 'draftPrice' }),
    fourPack: useField<number>({ path: 'fourPack' }),
    glass: useField<string>({ path: 'glass' }),
  } satisfies Record<FillPath, unknown>
  const [result, setResult] = useState<{ changes: FieldChange[]; notes: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Counts picks; a pick that is no longer the latest by the time its awaits
  // finish applies nothing, so two overlapping picks never mix their values.
  const latestPick = useRef(0)

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    const pick = ++latestPick.current
    setResult(null)
    setError(null)
    try {
      const label = readLabelFile(new Uint8Array(await file.arrayBuffer()))
      const style = label.style ? await findStyle(label.style) : null
      if (pick !== latestPick.current) return
      const current = Object.fromEntries(
        Object.entries(fields).map(([path, field]) => [path, field.value]),
      )
      const plan = planLabelFill(label, current, style)
      for (const change of plan.changes) fields[change.path].setValue(change.value as never)
      setResult(plan)
    } catch (err) {
      if (pick !== latestPick.current) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      // So picking the same file again still fires a change.
      input.value = ''
    }
  }

  if (hasSavePermission === false) return null

  return (
    <div className="field-type">
      <FieldLabel as="label" htmlFor={inputId} label="Fill from label" />
      <input id={inputId} type="file" accept=".label" onChange={onPick} />
      <FieldDescription
        path="labelFill"
        description="Pick a Label Lab .label file to fill the name, ABV, style, hops, UPC, prices and glass. Nothing is saved until you save the beer."
      />
      {error && (
        <div role="alert">
          <Banner type="danger">{error}</Banner>
        </div>
      )}
      <div aria-live="polite">
        {result && (
          <Banner
            type={result.changes.length > 0 && result.notes.length === 0 ? 'success' : 'default'}
          >
            <ul style={{ margin: 0, paddingInlineStart: '1.25em' }}>
              {result.changes.map((c) => (
                <li key={c.path}>
                  {c.from ? `${c.label}: ${c.from} → ${c.to}` : `${c.label}: ${c.to}`}
                </li>
              ))}
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            {result.changes.length > 0 && <p>Not saved yet: review, then Save.</p>}
          </Banner>
        )}
      </div>
    </div>
  )
}

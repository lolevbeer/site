'use client'

/**
 * Admin field at the top of the beer editor's Details tab: "Fill from label".
 * The editor picks a Label Lab `.label` file; the field reads it (see
 * lib/beers/label-file), sets the beer form's name, ABV, style, hops, UPC and
 * the UPC's tier prices and glass, and lists what changed and what it could not
 * use. The style is matched by name through the REST API, as the signed-in editor;
 * if that lookup fails the rest still fills and the style is left alone.
 *
 * Then it renders the beer's label images from the same file: it lists the
 * uploaded Label Masters (newest first), preselects the one the label names
 * (else the newest), draws the label on it (./label-plate-textures), and runs
 * the PDF tool's upload step (./generate-label-files), which uploads the
 * texture, metallic map, beer image and menu sprite sheet to Media right away
 * and sets the beer's image fields. Picking another master renders again, and
 * picking the same one retries a failed render. With no masters the text still
 * fills and the field says to upload one; a failed render or upload shows its
 * error and leaves the filled text in place.
 *
 * Nothing is saved: the editor reviews and saves the beer. A newer pick or
 * master choice supersedes an older one, which then applies nothing. Leaving
 * the tab mid-render stops the render (Payload unmounts inactive tabs).
 * Renders nothing for a viewer who cannot save the beer.
 */
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import {
  Banner,
  FieldDescription,
  FieldLabel,
  SelectInput,
  useDocumentInfo,
  useField,
} from '@payloadcms/ui'
import {
  defaultMaster,
  planLabelFill,
  readLabelFile,
  type FieldChange,
  type FillPath,
} from '@/lib/beers/label-file'
import type { LabelMaster } from '@/src/payload-types'
import { useGenerateLabelFiles } from './generate-label-files'
import { labelMasterIdOf, renderLabelTextures } from './label-plate-textures'

type Style = { id: string; name: string }
type Master = Pick<LabelMaster, 'id' | 'name' | 'masterId' | 'url'>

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

/** Every uploaded master, newest first, as the signed-in editor (`limit=0`:
 *  all of them, so the one a label names is never off the first page). */
async function fetchMasters(): Promise<Master[]> {
  const res = await fetch('/api/label-masters?sort=-createdAt&depth=0&limit=0', {
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`Couldn't load the label masters (${res.status})`)
  return ((await res.json()) as { docs: Master[] }).docs
}

/** A master's `.master` file bytes, from Payload's access-checked file URL. */
async function fetchMasterFile(master: Master): Promise<Uint8Array> {
  const res = master.url ? await fetch(master.url, { credentials: 'include' }) : null
  if (!res?.ok) throw new Error(`Couldn't load the master ${masterName(master)}`)
  return new Uint8Array(await res.arrayBuffer())
}

const masterName = (m: Master) => m.name || m.masterId || m.id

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
  const generateLabelFiles = useGenerateLabelFiles()
  const [result, setResult] = useState<{ changes: FieldChange[]; notes: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The image step: masters (null until loaded for the current label), the
  // chosen master's doc id, the master the label names, progress, outcome.
  const [masters, setMasters] = useState<Master[] | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [labelMasterId, setLabelMasterId] = useState<string | undefined>()
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [renderedWith, setRenderedWith] = useState<string | null>(null)
  // The current label's bytes, so a master change can render it again.
  const labelBytes = useRef<Uint8Array | null>(null)

  // Counts picks and master choices; one that is no longer the latest by the
  // time its awaits finish applies nothing, so overlapping runs never mix.
  const latestPick = useRef(0)
  // False once the editor leaves the tab, which stops a render in progress.
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  /** Renders `bytes` on `master` and applies the four image files, unless superseded. */
  const renderImages = async (pick: number, bytes: Uint8Array, master: Master) => {
    const current = () => pick === latestPick.current
    setImageError(null)
    setRenderedWith(null)
    setProgress({ pct: 0, label: 'Rendering label…' })
    try {
      const applied = await generateLabelFiles(
        async () => renderLabelTextures(bytes, await fetchMasterFile(master)),
        {
          onProgress: (p) => current() && setProgress(p),
          tabLeft: () => !mountedRef.current,
          superseded: () => !current(),
        },
      )
      if (applied && current()) setRenderedWith(masterName(master))
    } catch (err) {
      if (current()) setImageError(err instanceof Error ? err.message : String(err))
    } finally {
      if (current()) setProgress(null)
    }
  }

  /** Loads the masters for a freshly filled label and renders it on the default one. */
  const renderFromLabel = async (pick: number, bytes: Uint8Array) => {
    setProgress({ pct: 0, label: 'Loading label masters…' })
    try {
      const list = await fetchMasters()
      const named = list.length > 0 ? await labelMasterIdOf(bytes) : undefined
      if (pick !== latestPick.current) return
      setMasters(list)
      setLabelMasterId(named)
      const master = defaultMaster(list, named)
      if (!master) {
        setProgress(null)
        return
      }
      setChosen(master.id)
      await renderImages(pick, bytes, master)
    } catch (err) {
      if (pick === latestPick.current) {
        setImageError(err instanceof Error ? err.message : String(err))
        setProgress(null)
      }
    }
  }

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    const pick = ++latestPick.current
    setResult(null)
    setError(null)
    setMasters(null)
    setChosen(null)
    setProgress(null)
    setImageError(null)
    setRenderedWith(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const label = readLabelFile(bytes)
      const style = label.style ? await findStyle(label.style) : null
      if (pick !== latestPick.current) return
      const current = Object.fromEntries(
        Object.entries(fields).map(([path, field]) => [path, field.value]),
      )
      const plan = planLabelFill(label, current, style)
      for (const change of plan.changes) fields[change.path].setValue(change.value as never)
      setResult(plan)
      labelBytes.current = bytes
      // Not awaited: the image step reports in the field on its own.
      void renderFromLabel(pick, bytes)
    } catch (err) {
      if (pick !== latestPick.current) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      // So picking the same file again still fires a change.
      input.value = ''
    }
  }

  const onChooseMaster = (option: unknown) => {
    const value = (Array.isArray(option) ? option[0] : option) as { value?: unknown } | null
    const master = masters?.find((m) => m.id === value?.value)
    // The chosen master again only retries a render that failed.
    if (!master || !labelBytes.current || (master.id === chosen && !imageError)) return
    setChosen(master.id)
    void renderImages(++latestPick.current, labelBytes.current, master)
  }

  if (hasSavePermission === false) return null

  const chosenMaster = masters?.find((m) => m.id === chosen)
  const hint =
    chosenMaster && labelMasterId && chosenMaster.masterId === labelMasterId
      ? 'Matches this label'
      : !masters?.some((m) => labelMasterId && m.masterId === labelMasterId)
        ? 'No master matches this label'
        : undefined
  const changed = (result?.changes.length ?? 0) > 0 || renderedWith !== null

  return (
    <div className="field-type">
      <FieldLabel as="label" htmlFor={inputId} label="Fill from label" />
      <input id={inputId} type="file" accept=".label" onChange={onPick} />
      <FieldDescription
        path="labelFill"
        description="Pick a Label Lab .label file to fill the name, ABV, style, hops, UPC, prices and glass, and to render the beer's label images (uploaded right away; stay on this tab until they finish). Nothing is saved until you save the beer."
      />
      {error && (
        <div role="alert">
          <Banner type="danger">{error}</Banner>
        </div>
      )}
      {masters?.length === 0 && <Banner type="default">Upload a master first</Banner>}
      {masters && masters.length > 0 && (
        <SelectInput
          path="labelFillMaster"
          name="labelFillMaster"
          label="Label master"
          options={masters.map((m) => ({ label: masterName(m), value: m.id }))}
          value={chosen ?? undefined}
          onChange={onChooseMaster}
          isClearable={false}
          description={hint}
        />
      )}
      {progress && (
        <div>
          <progress value={progress.pct} max={100} style={{ width: '100%', display: 'block' }} />
          <small>{progress.label}</small>
        </div>
      )}
      {imageError && (
        <div role="alert">
          <Banner type="danger">{imageError}</Banner>
        </div>
      )}
      <div aria-live="polite">
        {result && (
          <Banner type={changed && result.notes.length === 0 ? 'success' : 'default'}>
            <ul style={{ margin: 0, paddingInlineStart: '1.25em' }}>
              {result.changes.map((c) => (
                <li key={c.path}>
                  {c.from ? `${c.label}: ${c.from} → ${c.to}` : `${c.label}: ${c.to}`}
                </li>
              ))}
              {renderedWith && <li>Images rendered with master {renderedWith}</li>}
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            {changed && <p>Not saved yet: review, then Save.</p>}
          </Banner>
        )}
      </div>
    </div>
  )
}

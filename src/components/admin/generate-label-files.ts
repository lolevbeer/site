'use client'

/**
 * The step both label-image tools share once they have a label texture and a
 * metalness map: bake the beer image still and the can-rotation sprite sheet
 * (./record-can-video), upload all four files to the media collection, and set
 * the beer form's labelBase / labelMetalness / image / labelVideo fields to
 * them. Nothing is saved; the editor saves the beer.
 *
 * LabelTextureGenerator rasterizes PDFs; LabelFill renders a Label Lab
 * `.label` on a master. Payload renders only the active tab, so either field
 * can unmount mid-run. The caller's `tabLeft` decides what that does: the PDF
 * tool's run stops mid-render once its field is gone (a render that already
 * finished still uploads); LabelFill's never stops. A run applies the four
 * files together, so a failed or abandoned run never leaves a half-updated set.
 * Only the latest run for a beer applies its files, whichever tool started it;
 * an older one still rendering stops there, before it uploads anything.
 * Files are named after the beer's slug, else its name, else "beer".
 */
import { useEffect, useRef } from 'react'
import { useDocumentInfo, useField } from '@payloadcms/ui'
import { slugify } from '@/src/collections/utils/generateUniqueSlug'
import { canvasToWebpBlob } from './pdf-label-textures'

// Latest run number per beer (unsaved beers share one key): a remounted field
// can start a run while an earlier one is still uploading, and only the latest applies.
const latestRun = new Map<number | string, number>()

/** Create a media doc from a blob; returns the new doc id. */
async function uploadMedia(blob: Blob, filename: string, alt: string): Promise<string> {
  const form = new FormData()
  form.append('file', new File([blob], filename, { type: blob.type }))
  form.append('_payload', JSON.stringify({ alt }))
  const res = await fetch('/api/media', { method: 'POST', body: form, credentials: 'include' })
  if (!res.ok) throw new Error(`Media upload failed (${res.status})`)
  return (await res.json()).doc.id
}

/** Encode a canvas as WebP (to stay under Vercel's request-body limit) and
 *  create a media doc; returns the new doc id. */
async function uploadWebp(canvas: HTMLCanvasElement, alt: string): Promise<string> {
  return uploadMedia(await canvasToWebpBlob(canvas), `${alt}.webp`, alt)
}

export type LabelTextures = { baseCanvas: HTMLCanvasElement; metalnessCanvas: HTMLCanvasElement }

export interface GenerateOptions {
  /** Progress from 25% on (the caller reports the texture step before that). */
  onProgress: (progress: { pct: number; label: string }) => void
  /** True when the run should stop mid-render because its field unmounted
   *  (the PDF tool); LabelFill passes a constant false. */
  tabLeft: () => boolean
  /** True once the caller has started something newer (a newer run for the
   *  beer counts without it): the run stops mid-render (throwing an error the
   *  caller can ignore), or applies nothing if its render had already finished. */
  superseded?: () => boolean
}

/**
 * Returns `generateLabelFiles(makeTextures, options)`: claims the beer's latest
 * run, makes the textures, then renders, uploads and applies the four files.
 * Resolves true when the files were applied, false when a newer run won.
 * Throws on a failed render or upload (nothing applied).
 */
export function useGenerateLabelFiles() {
  const { id } = useDocumentInfo()
  const { value: slug } = useField<string>({ path: 'slug' })
  const { value: beerName } = useField<string>({ path: 'name' })
  // The latest slug and name, read when a run starts: LabelFill fills the
  // name and then starts the run from a closure of an earlier render.
  const naming = useRef({ slug, beerName })
  useEffect(() => {
    naming.current = { slug, beerName }
  }, [slug, beerName])
  const { setValue: setBase } = useField<string>({ path: 'labelBase' })
  const { setValue: setMetalness } = useField<string>({ path: 'labelMetalness' })
  // The `labelVideo` field now holds the can-rotation sprite sheet (the field
  // keeps its legacy name to avoid a schema migration).
  const { setValue: setSprite } = useField<string>({ path: 'labelVideo' })
  const { setValue: setImage } = useField<string>({ path: 'image' })

  return async function generateLabelFiles(
    makeTextures: () => Promise<LabelTextures>,
    { onProgress, tabLeft, superseded = () => false }: GenerateOptions,
  ): Promise<boolean> {
    // Claimed before the textures are made, so the run started last wins.
    const runKey = id ?? 'unsaved'
    const run = (latestRun.get(runKey) ?? 0) + 1
    latestRun.set(runKey, run)
    /** True once the caller, or either tool, has started a newer run for this beer. */
    const outrun = () => latestRun.get(runKey) !== run || superseded()
    /** Abandon a run whose tab was left, or that was superseded, while it is still rendering. */
    const stopIfAbandoned = () => {
      if (tabLeft()) throw new Error('Label generation stopped: its tab was left.')
      if (outrun()) throw new Error('Label generation stopped: a newer one started.')
    }
    const name = naming.current.slug || slugify(naming.current.beerName ?? '') || 'beer'
    const { baseCanvas, metalnessCanvas } = await makeTextures()
    stopIfAbandoned()
    // Bake the beer image still + the can-rotation sprite sheet (both WebP,
    // to stay under Vercel's request-body limit). Stage weights are rough
    // wall-clock shares; the sprite loop (72 frames) dominates and reports
    // real per-frame progress.
    onProgress({ pct: 25, label: 'Rendering can…' })
    const { generateCanRenders } = await import('./record-can-video')
    const { still, sprite } = await generateCanRenders(
      baseCanvas,
      metalnessCanvas,
      (done, total) => {
        stopIfAbandoned()
        onProgress({
          pct: 25 + (done / total) * 60,
          label: `Rendering sprite frames (${done}/${total})…`,
        })
      },
    )
    onProgress({ pct: 85, label: 'Uploading label files…' })
    // The sprite sheet goes first, alone: it is the largest file and the one
    // likeliest to hit Vercel's 413, and if it fails nothing else has been
    // uploaded to orphan (media docs and their Blob files are never cleaned up).
    const spriteId = await uploadMedia(sprite, `${name}-can-sprite.webp`, `${name} can rotation`)
    const [baseId, metalnessId, imageId] = await Promise.all([
      uploadWebp(baseCanvas, `${name}-label-base`),
      uploadWebp(metalnessCanvas, `${name}-label-metalness`),
      uploadMedia(still, `${name}-can.webp`, `${name} can`),
    ])
    // All four together, even if the tab was left once the render finished
    // (the form outlives the tab), unless a newer run for this beer started
    // since: its files win, and this run's uploads are left orphaned.
    if (outrun()) return false
    setBase(baseId)
    setMetalness(metalnessId)
    setImage(imageId)
    setSprite(spriteId)
    return true
  }
}

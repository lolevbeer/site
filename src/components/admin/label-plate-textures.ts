/**
 * The `.label` route to a beer's label textures: renders a Label Lab label on
 * a master with Label Lab's own render bundle (vendor/label-render, refreshed
 * by scripts/vendor-label-render.sh) and the fonts in public/label-fonts, then
 * makes the same texture + metalness pair the PDF route does
 * (./pdf-label-textures). LabelFill uses it.
 *
 * Browser-only: the bundle draws through `document`, so it is imported on first
 * use, which also keeps it out of the admin's initial bundle.
 */
import type { FontBytes } from '@/vendor/label-render/label-render'
import { MAX_AREA, metalnessFrom } from './pdf-label-textures'

const loadBundle = () => import('@/vendor/label-render/label-render')

const FACES = { regular: 'Regular', semibold: 'SemiBold', bold: 'Bold' } as const
const FAMILIES = { poppins: 'Poppins', 'barlow-condensed': 'BarlowCondensed' } as const

/** One font file's bytes from /label-fonts/. */
async function fetchFont(file: string): Promise<Uint8Array> {
  const res = await fetch(`/label-fonts/${file}`)
  if (!res.ok) throw new Error(`Couldn't load the label font ${file} (${res.status})`)
  return new Uint8Array(await res.arrayBuffer())
}

// Fetched once per admin session; a failed fetch is forgotten so the next render retries.
let fonts: Promise<FontBytes> | undefined
function loadFonts(): Promise<FontBytes> {
  fonts ??= Promise.all(
    Object.entries(FAMILIES).map(async ([family, prefix]) => {
      const faces = await Promise.all(
        Object.entries(FACES).map(
          async ([face, suffix]) => [face, await fetchFont(`${prefix}-${suffix}.ttf`)] as const,
        ),
      )
      return [family, Object.fromEntries(faces)] as const
    }),
  ).then((families) => Object.fromEntries(families) as FontBytes)
  fonts.catch(() => (fonts = undefined))
  return fonts
}

/** The master id a `.label` names (undefined for one that names none). */
export async function labelMasterIdOf(label: Uint8Array): Promise<string | undefined> {
  return (await loadBundle()).labelMasterId(label)
}

/**
 * The label texture and metalness map for `label` drawn on `master`, at the
 * PDF route's size budget. Throws the bundle's own message for a label it
 * can't render (e.g. "Open and save this label in Label Lab first").
 */
export async function renderLabelTextures(
  label: Uint8Array,
  master: Uint8Array,
): Promise<{ baseCanvas: HTMLCanvasElement; metalnessCanvas: HTMLCanvasElement }> {
  const [{ renderLabelPlates }, fontBytes] = await Promise.all([loadBundle(), loadFonts()])
  const { art, mask } = await renderLabelPlates({
    label,
    master,
    fonts: fontBytes,
    maxArea: MAX_AREA,
  })
  // The bundle always draws the mask plate: with no mask art it is a white-ink
  // flood with the metallic elements knocked out, as Label Lab prints it.
  // The upload step encodes with toBlob and the can renderer takes
  // HTMLCanvasElements, so the art plate is copied into one.
  const baseCanvas = document.createElement('canvas')
  baseCanvas.width = art.width
  baseCanvas.height = art.height
  baseCanvas.getContext('2d')!.drawImage(art, 0, 0)
  return { baseCanvas, metalnessCanvas: metalnessFrom(baseCanvas, mask) }
}

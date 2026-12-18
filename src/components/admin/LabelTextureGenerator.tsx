'use client'

/**
 * Admin field for generating 3D can-label textures, the beer image still,
 * and the menu can-rotation sprite sheet. Runs captiva's PDF→texture pipeline (see
 * ./pdf-label-textures) in the admin browser, uploads the results to the
 * media collection, and wires them into the beer's labelBase /
 * labelMetalness / labelVideo / image fields (image stays editable so a
 * hand-shot photo can override the render).
 * Built from Payload UI primitives (Dropzone/FieldLabel/FieldDescription/Button/Banner) so
 * it matches the rest of the admin. Source PDFs are not stored — the
 * generated files are the canonical output.
 *
 * Rendering the can, uploading and applying the four files is shared with
 * LabelFill (./generate-label-files), which describes how a run survives the
 * editor leaving this tab ("Label & images"; Payload renders only the active tab).
 */
import { useEffect, useRef, useState } from 'react'
import { Banner, Button, FieldDescription, FieldLabel } from '@payloadcms/ui'
import { LabelFilePicker } from './LabelFilePicker'
import { useGenerateLabelFiles } from './generate-label-files'
import { processLabelPdfs } from './pdf-label-textures'

export function LabelTextureGenerator() {
  const generateLabelFiles = useGenerateLabelFiles()
  const [artFile, setArtFile] = useState<File | null>(null)
  const [maskFile, setMaskFile] = useState<File | null>(null)
  // Non-null while generating: drives the progress bar + stage label.
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null)
  const [status, setStatus] = useState<{ type: 'danger' | 'success'; msg: string } | null>(null)
  const busy = progress !== null
  // False once the editor leaves the tab (see ./generate-label-files).
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const generate = async () => {
    // The button stays disabled until the art PDF is chosen; this narrows the type.
    if (!artFile) return
    setStatus(null)
    setProgress({ pct: 0, label: 'Rendering label PDFs…' })
    try {
      const applied = await generateLabelFiles(
        async () =>
          processLabelPdfs(
            await artFile.arrayBuffer(),
            maskFile ? await maskFile.arrayBuffer() : null,
          ),
        { onProgress: setProgress, tabLeft: () => !mountedRef.current },
      )
      if (!applied) return
      setStatus({
        type: 'success',
        msg: 'Textures, can image + rotation sprite generated — save the beer to keep them',
      })
    } catch (err) {
      setStatus({ type: 'danger', msg: err instanceof Error ? err.message : String(err) })
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="field-type">
      <FieldLabel as="h3" label="3D label textures" />
      <div style={{ display: 'flex', gap: 'var(--spacer-3)', flexWrap: 'wrap' }}>
        <LabelFilePicker
          label="Label art PDF"
          accept="application/pdf"
          buttonText={artFile?.name ?? 'Select a PDF'}
          onSelect={setArtFile}
        />
        <LabelFilePicker
          label="Metallic mask PDF (optional)"
          accept="application/pdf"
          buttonText={maskFile?.name ?? 'Select a PDF'}
          onSelect={setMaskFile}
        />
      </div>
      {/* The action gets its own row under the inputs it consumes, and stays
          disabled until the required art PDF is chosen. */}
      <div style={{ display: 'flex', gap: 'var(--spacer-3)', alignItems: 'center' }}>
        <Button onClick={generate} disabled={busy || !artFile} margin={false}>
          {busy ? 'Generating…' : 'Generate label files'}
        </Button>
        <FieldDescription
          path="labelTextures"
          description="Creates the label texture, metallic map, beer image, and menu sprite sheet. Stay on this tab until it finishes."
        />
      </div>
      {progress && (
        <div style={{ marginTop: '8px' }}>
          <progress value={progress.pct} max={100} style={{ width: '100%', display: 'block' }} />
          <small>{progress.label}</small>
        </div>
      )}
      {status && <Banner type={status.type}>{status.msg}</Banner>}
    </div>
  )
}

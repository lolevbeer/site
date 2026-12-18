/**
 * Guards the vendored copy of Label Lab's render bundle (vendor/label-render/).
 * The admin's Fill from label loads the bundle in the browser and fetches the
 * fonts it names from /label-fonts/, so a bundle that names a font we didn't copy
 * would fail only at runtime. Refresh with scripts/vendor-label-render.sh.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const vendorDir = join(root, 'vendor/label-render')
const bundle = readFileSync(join(vendorDir, 'label-render.js'), 'utf8')

describe('vendored Label Lab render bundle', () => {
  it('records the art-files commit it was built from', () => {
    expect(readFileSync(join(vendorDir, 'SOURCE'), 'utf8').trim()).toMatch(/^[0-9a-f]{40}$/)
  })

  it('has every font file the bundle names in public/label-fonts', () => {
    const names = [...new Set(bundle.match(/[\w-]+\.ttf/g) ?? [])]
    expect(names.length).toBeGreaterThanOrEqual(6)
    for (const name of names) {
      expect(existsSync(join(root, 'public/label-fonts', name)), name).toBe(true)
    }
  })

  it('exports renderLabelPlates and labelMasterId', () => {
    const exports = bundle.match(/export\s*\{[^}]*\}/g)?.join(' ') ?? ''
    expect(exports).toMatch(/\brenderLabelPlates\b/)
    expect(exports).toMatch(/\blabelMasterId\b/)
  })
})

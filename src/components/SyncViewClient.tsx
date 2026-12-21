'use client'

import {
  Banner,
  Button,
  CheckboxInput,
  Gutter,
  Pill,
  SetStepNav,
  TextInput,
  toast,
} from '@payloadcms/ui'
import React, { useEffect, useRef, useState } from 'react'

import {
  useSSEImport,
  type ImportLogEntry,
  type ProgressData,
  type SSEData,
  type SSEImportRunOptions,
} from '@/lib/hooks/use-sse-import'
import { logger } from '@/lib/utils/logger'
import { getSiteContentData } from '@/src/actions/admin-data'

import './SyncViewClient.scss'

const feeds = [
  { region: 'pa', label: 'Pennsylvania · Sarene' },
  { region: 'oh', label: 'Ohio · Sixth City' },
] as const

type Region = (typeof feeds)[number]['region']

interface RunResult {
  dryRun: boolean
  updated: number
  skipped: number
  errors: number
}

interface DistributorResult extends RunResult {
  source: string
  imported: number
  details: string[]
}

/** Keep the source and preview mode with the run, including failures before streaming starts. */
function distributorRun(source: string, dryRun = false): SSEImportRunOptions<DistributorResult> {
  function result(data: SSEData): DistributorResult {
    const details = data.details as string[] | undefined
    const error = data.error ? String(data.error) : null
    return {
      source,
      dryRun,
      imported: Number(data.imported ?? 0),
      updated: Number(data.updated ?? 0),
      skipped: Number(data.skipped ?? 0),
      errors: Number(data.errors ?? (error ? 1 : 0)),
      // CSV validation errors include one detail per invalid row.
      details: error && !details?.length ? [error] : (details ?? []),
    }
  }

  return {
    getResults: result,
    onJSON: (data, _response, { setResults }) => {
      setResults(result({ error: 'Import failed', ...data }))
    },
    onException: (error, { setResults }) => {
      setResults(result({ error: error instanceof Error ? error.message : 'Import failed' }))
    },
  }
}

// SyncView gates the tools to admins server-side.
export const SyncViewClient: React.FC = () => {
  const [urls, setUrls] = useState<Record<Region, string>>({ pa: '', oh: '' })
  const [urlStatus, setUrlStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState<Region | null>(null)
  const feedsBusy = saving || importing !== null
  const dist = useSSEImport<DistributorResult>({
    logLimit: 50,
    handlers: ({ appendLog }) => ({
      item: (raw) => {
        const data = raw as SSEData
        appendLog(String(data.type ?? 'status'), String(data.message ?? ''))
      },
    }),
  })

  const csvInput = useRef<HTMLInputElement>(null)
  const [csvDryRun, setCsvDryRun] = useState(true)
  const csv = useSSEImport<DistributorResult>()

  const [recalcDryRun, setRecalcDryRun] = useState(true)
  const recalc = useSSEImport<RunResult>({
    // A later checkbox change only affects the next run, never the previous report.
    getResults: (data) => {
      const results = data.results as Omit<RunResult, 'dryRun'> | undefined
      return results ? { ...results, dryRun: data.dryRun === true } : null
    },
  })

  useEffect(() => {
    getSiteContentData()
      .then((data) => {
        setUrls({ pa: data.distributorPaUrl || '', oh: data.distributorOhUrl || '' })
        setUrlStatus('ready')
      })
      .catch(() => setUrlStatus('error'))
  }, [])

  // The import reads the saved global. Never start it against a stale QuickLink.
  async function saveDistributorUrls(): Promise<boolean> {
    setSaving(true)
    try {
      const response = await fetch('/api/update-distributor-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ distributorPaUrl: urls.pa, distributorOhUrl: urls.oh }),
      })

      if (!response.ok) {
        const data = await response.json()
        logger.error('Failed to save URLs:', undefined, {
          status: response.status,
          error: data.error,
        })
        toast.error(data.error || 'Failed to save distributor URLs')
        return false
      }
      toast.success('Distributor URLs saved')
      return true
    } catch (error) {
      logger.error('Failed to save URLs:', error)
      toast.error('Failed to save distributor URLs')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function importDistributors(region: Region) {
    if (!(await saveDistributorUrls())) return

    setImporting(region)
    try {
      await dist.run(
        `/api/import-distributors?region=${region}`,
        distributorRun(region.toUpperCase()),
      )
    } finally {
      setImporting(null)
    }
  }

  async function uploadCsv(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    // Allow choosing the same file again to apply a preview or retry an error.
    event.currentTarget.value = ''
    const body = new FormData()
    body.append('file', file)
    if (csvDryRun) body.append('dryRun', 'true')
    await csv.run('/api/import-distributors-csv', { body, ...distributorRun('CSV', csvDryRun) })
  }

  return (
    <Gutter>
      <SetStepNav nav={[{ label: 'Sync' }]} />
      <div className="sync-view">
        <h1>Sync</h1>
        <section aria-labelledby="feed-heading">
          <div>
            <div className="sync-view__row">
              <h2 id="feed-heading">Distributor feeds</h2>
              <Button
                buttonStyle="secondary"
                disabled={urlStatus !== 'ready' || feedsBusy}
                onClick={saveDistributorUrls}
              >
                {saving ? 'Saving…' : 'Save URLs'}
              </Button>
            </div>
            <p>Import saves both Encompass8 JSON QuickLinks, then updates the selected state.</p>
          </div>
          {urlStatus === 'error' && (
            <Banner type="danger">Could not load saved URLs. Reload the page to try again.</Banner>
          )}
          <div className="sync-view__feeds">
            {feeds.map(({ region, label }) => (
              <div key={region} className="sync-view__feed">
                <TextInput
                  id={`dist-url-${region}`}
                  path={`dist-url-${region}`}
                  label={label}
                  placeholder={urlStatus === 'loading' ? 'Loading…' : 'Paste QuickLink URL'}
                  size="medium"
                  value={urls[region]}
                  readOnly={urlStatus !== 'ready' || feedsBusy}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setUrls({ ...urls, [region]: event.target.value })
                  }
                />
                <Button
                  onClick={() => importDistributors(region)}
                  disabled={!urls[region].trim() || feedsBusy}
                >
                  {importing === region ? 'Importing…' : `Import ${region.toUpperCase()}`}
                </Button>
              </div>
            ))}
          </div>
          {dist.progress && <ImportProgress progress={dist.progress} />}
          {dist.running && dist.logs.length > 0 && <RunLog logs={dist.logs} />}
          {dist.results && <DistributorReport result={dist.results} />}
        </section>

        <section aria-labelledby="csv-heading">
          <div className="sync-view__row">
            <div>
              <h2 id="csv-heading">Distributor CSV</h2>
              <p>
                US or international. Requires <strong>name</strong> and <strong>address</strong>.{' '}
                <a href="/distributor-csv-import.md" download>
                  Download format
                </a>
              </p>
            </div>
            <input
              ref={csvInput}
              type="file"
              accept=".csv"
              onChange={uploadCsv}
              disabled={csv.running}
              hidden
              id="distributor-csv-upload"
            />
            <RunControls
              id="distributor-csv-dry-run"
              label="Distributor CSV"
              dryRun={csvDryRun}
              setDryRun={setCsvDryRun}
              running={csv.running}
              preview="Preview CSV"
              action="Import CSV"
              pending="Importing…"
              onRun={() => csvInput.current?.click()}
            />
          </div>
          <details>
            <summary>Optional CSV columns</summary>
            <p>
              city, state, zip, country (two-letter code), latitude, longitude, phone, region,
              customerType, website, active. The map lookup fills blank city, state and country
              fields without changing values you supply. Preview the resolved addresses before
              importing. The format download includes instructions for converting sales data.
            </p>
          </details>
          {csv.progress && <ImportProgress progress={csv.progress} />}
          {csv.results && <DistributorReport result={csv.results} />}
        </section>

        <section aria-labelledby="prices-heading">
          <div className="sync-view__row">
            <div>
              <h2 id="prices-heading">Beer prices</h2>
              <p>Recalculate half-pour and single-can prices. Skips half-pour-only beers.</p>
            </div>
            <RunControls
              id="recalc-dry-run"
              label="Beer prices"
              dryRun={recalcDryRun}
              setDryRun={setRecalcDryRun}
              running={recalc.running}
              preview="Preview recalculation"
              action="Recalculate prices"
              pending="Recalculating…"
              onRun={() =>
                recalc.run(`/api/recalculate-beer-prices${recalcDryRun ? '?dryRun=true' : ''}`)
              }
            />
          </div>
          {recalc.results && (
            <RunSummary
              title={recalc.results.dryRun ? 'Price preview' : 'Price recalculation'}
              result={recalc.results}
            />
          )}
          {recalc.logs.length > 0 && (
            <details open={!recalc.results || recalc.results.errors > 0}>
              <summary>Recalculation log</summary>
              <RunLog logs={recalc.logs} />
            </details>
          )}
        </section>
      </div>
    </Gutter>
  )
}

function RunControls({
  id,
  label,
  dryRun,
  setDryRun,
  running,
  preview,
  action,
  pending,
  onRun,
}: {
  id: string
  label: string
  dryRun: boolean
  setDryRun: (value: boolean) => void
  running: boolean
  preview: string
  action: string
  pending: string
  onRun: () => void
}) {
  const buttonLabel = dryRun ? preview : action
  const pendingLabel = dryRun ? 'Previewing…' : pending
  return (
    <div className="sync-view__controls">
      <CheckboxInput
        id={id}
        aria-label={`Dry run: ${label}`}
        checked={dryRun}
        onToggle={(event) => setDryRun(event.target.checked)}
        readOnly={running}
        label="Dry run"
      />
      <Button onClick={onRun} disabled={running} buttonStyle={dryRun ? 'secondary' : 'primary'}>
        {running ? pendingLabel : buttonLabel}
      </Button>
    </div>
  )
}

function ImportProgress({ progress }: { progress: ProgressData }) {
  return (
    <div className="sync-view__progress">
      <span>{progress.name}</span>
      <span>
        {progress.current} / {progress.total} ({progress.percent}%)
      </span>
      <progress aria-label="Import progress" max={100} value={progress.percent} />
    </div>
  )
}

function RunLog({ logs }: { logs: ImportLogEntry[] }) {
  return (
    <div className="sync-view__log" role="log">
      {logs.map((log) => (
        <div key={log.id} className={`sync-view__log--${log.type}`}>
          {log.message}
        </div>
      ))}
    </div>
  )
}

function detailTone(detail: string) {
  if (detail.startsWith('Error') || detail.startsWith('Line ')) return 'sync-view__log--error'
  if (detail.startsWith('Warning')) return 'sync-view__log--warning'
  if (/^(Imported|Created|Updated)/.test(detail)) return 'sync-view__log--success'
}

function DistributorReport({ result }: { result: DistributorResult }) {
  return (
    <>
      <RunSummary
        title={`${result.source} ${result.dryRun ? 'preview' : 'import'}`}
        result={result}
      />
      {result.details.length > 0 && (
        <details open={result.dryRun || result.errors > 0}>
          <summary>Import details ({result.details.length})</summary>
          <div className="sync-view__log">
            {result.details.map((detail, index) => (
              <div key={index} className={detailTone(detail)}>
                {detail}
              </div>
            ))}
          </div>
        </details>
      )}
    </>
  )
}

function RunSummary({ title, result }: { title: string; result: RunResult | DistributorResult }) {
  const { dryRun, updated, skipped, errors } = result
  const hasImports = 'imported' in result
  const failed = errors > 0 && updated === 0 && (!hasImports || result.imported === 0)
  const errorType = failed ? 'danger' : 'warning'
  return (
    <div role="status">
      <Banner type={errors ? errorType : 'success'}>
        <div className="sync-view__counts">
          <strong>{title}</strong>
          {hasImports && !failed && (
            <Pill pillStyle="success">
              {result.imported} {dryRun ? 'would import' : 'imported'}
            </Pill>
          )}
          {!failed && (!hasImports || updated > 0) && (
            <Pill pillStyle="success">
              {updated} {dryRun ? 'would update' : 'updated'}
            </Pill>
          )}
          {(!failed || skipped > 0) && <Pill pillStyle="light">{skipped} skipped</Pill>}
          {errors > 0 && (
            <Pill pillStyle="error">
              {errors} {errors === 1 ? 'error' : 'errors'}
            </Pill>
          )}
        </div>
      </Banner>
    </div>
  )
}

export default SyncViewClient

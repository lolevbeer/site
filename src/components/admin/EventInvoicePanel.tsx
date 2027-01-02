'use client'

/**
 * Rental invoices on an inquiry or a private event: what was sent and its
 * status in Square, and "Create invoice". Creating one is two steps: check the
 * details and price, then read the whole contract and press "Send invoice".
 * Nothing leaves before that. Admins and event managers only; the actions it
 * calls check the role too.
 */
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, useAuth, useDocumentInfo, useFormModified } from '@payloadcms/ui'
import {
  getInvoicePanel,
  previewInvoice,
  retryEventInvoice,
  sendEventInvoice,
  startInvoice,
  type InvoicePanelData,
  type InvoiceSummary,
} from '@/src/actions/event-invoices'
import { EVENT_MANAGER_ROLES, hasRole } from '@/src/access/roles'
import type { User } from '@/src/payload-types'
import type { InvoiceDraft, InvoiceInput, InvoiceSource } from '@/lib/bookings/invoice-draft'
import type { PricedSpace } from '@/lib/bookings/quote'
import { formatCents, formatDate, formatTime } from '@/lib/utils/formatters'
import { ReviewReasons } from './QuoteSummary'

const FIELD: CSSProperties = { display: 'grid', gap: 4 }
const LINK: CSSProperties = { textDecoration: 'underline' }
const ROW: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 16, marginBlock: 12 }
// Payload's reset strips the borders from plain inputs.
const CONTROL: CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  padding: '6px 8px',
}

const SEND_FAILED = 'Something went wrong. Reload the page to see whether the invoice was sent.'

/** The form's boxes as typed; prices in dollars. */
type FormValues = Omit<InvoiceInput, 'space' | 'spillover' | 'rentalCents' | 'barMinimumCents'> & {
  spaceIndex: number
  rental: string
  barMinimum: string
}

/** `terms` can be edited; `previewedTerms` stays as the server wrote it. */
type Preview = { title: string; terms: string; previewedTerms: string; dueDate: string }

const dollars = (cents: number | null) => (cents === null ? '' : String(cents / 100))
/** NaN for anything that isn't a price; the server turns that into a message. */
const cents = (typed: string) => Math.round(Number(typed) * 100)

const pricesOf = ({ quote }: PricedSpace) => ({
  rental: dollars(quote.rentalCents),
  barMinimum: dollars(quote.barMinimumCents),
})

function initialValues(draft: InvoiceDraft): FormValues {
  const { picked, recipientName, recipientEmail, company } = draft
  // Server answers are copies, so find the picked space by what it is, not by reference.
  const spaceIndex = draft.spaces.findIndex(
    ({ quote }) =>
      quote.space === picked?.quote.space && quote.spillover === picked.quote.spillover,
  )
  return {
    recipientName,
    recipientEmail,
    company,
    reason: '',
    outsideFoodApproved: false,
    spaceIndex,
    ...(picked ? pricesOf(picked) : { rental: '', barMinimum: '' }),
  }
}

function toInput(draft: InvoiceDraft, values: FormValues): InvoiceInput {
  const { spaceIndex, rental, barMinimum, ...rest } = values
  const quote = draft.spaces[spaceIndex]?.quote
  return {
    ...rest,
    space: quote?.space ?? '',
    spillover: quote?.spillover ?? false,
    rentalCents: cents(rental),
    barMinimumCents: barMinimum.trim() === '' ? null : cents(barMinimum),
  }
}

export function EventInvoicePanel() {
  const { user } = useAuth()
  const { id, collectionSlug } = useDocumentInfo()
  if (!id || !hasRole(user as User | null, EVENT_MANAGER_ROLES)) return null
  return (
    <InvoicePanel
      source={{ collection: collectionSlug as InvoiceSource['collection'], id: String(id) }}
    />
  )
}

function InvoicePanel({ source: { collection, id } }: { source: InvoiceSource }) {
  const unsaved = useFormModified()
  const [panel, setPanel] = useState<InvoicePanelData | null>(null)
  const [draft, setDraft] = useState<InvoiceDraft | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(
    () =>
      getInvoicePanel({ collection, id })
        .then(setPanel)
        .catch(() => setError('Could not load the invoices. Reload the page to try again.')),
    [collection, id],
  )
  useEffect(() => void refresh(), [refresh])

  async function start() {
    setBusy(true)
    setError('')
    const answer = await startInvoice({ collection, id }).catch(() => null)
    if (answer?.ok) setDraft(answer.value)
    else setError(answer?.error ?? 'Could not start the invoice. Try again in a minute.')
    setBusy(false)
  }

  async function retry(invoiceId: string) {
    setBusy(true)
    setError('')
    const answer = await retryEventInvoice(invoiceId).catch(() => null)
    if (!answer?.ok) setError(answer?.error ?? SEND_FAILED)
    await refresh()
    setBusy(false)
  }

  if (!panel && !error) return null
  if (panel && !panel.environment && panel.invoices.length === 0) return null

  return (
    <section aria-label="Rental invoice" style={{ marginBlock: 24 }}>
      <h3>Rental invoice</h3>
      {panel?.environment === 'sandbox' && (
        <p>Square test mode: no real invoice, money or booking.</p>
      )}
      {panel?.invoices.map((invoice) => (
        <InvoiceLine key={invoice.id} invoice={invoice}>
          {invoice.status === 'SENDING' && invoice.environment === panel.environment && (
            <Button buttonStyle="secondary" disabled={busy} onClick={() => void retry(invoice.id)}>
              Try sending again
            </Button>
          )}
        </InvoiceLine>
      ))}
      {error && <p role="alert">{error}</p>}
      {draft && (
        <InvoiceEditor
          draft={draft}
          source={{ collection, id }}
          onClose={() => {
            setDraft(null)
            void refresh()
          }}
        />
      )}
      {panel?.environment && !draft && (
        <>
          <Button disabled={busy || unsaved} onClick={() => void start()} margin={false}>
            Create invoice
          </Button>
          {unsaved && <p>Save your changes first. The invoice uses what is saved.</p>}
        </>
      )}
    </section>
  )
}

function InvoiceLine({ invoice, children }: { invoice: InvoiceSummary; children?: ReactNode }) {
  const { id, title, statusLabel, amountCents, dueDate, publicUrl, flag, sendError } = invoice
  return (
    <div style={{ marginBlock: 12 }}>
      <a href={`/admin/collections/event-invoices/${id}`} style={LINK}>
        {title}
      </a>
      <div>
        <strong>{statusLabel}</strong>, {formatCents(amountCents)}, due {formatDate(dueDate)}
        {publicUrl && (
          <>
            {' · '}
            <a href={publicUrl} target="_blank" rel="noreferrer" style={LINK}>
              Payment page
            </a>
          </>
        )}
      </div>
      {flag && <p role="alert">{flag}</p>}
      {sendError && <p role="alert">{sendError}</p>}
      {children}
    </div>
  )
}

function InvoiceEditor({
  draft,
  source,
  onClose,
}: {
  draft: InvoiceDraft
  source: InvoiceSource
  onClose: () => void
}) {
  const [values, setValues] = useState(() => initialValues(draft))
  // One key per draft: pressing "Send invoice" twice, or after a timeout, sends one invoice.
  const [sendKey] = useState(() => crypto.randomUUID())
  const [preview, setPreview] = useState<Preview | null>(null)
  const [existing, setExisting] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function showPreview() {
    setBusy(true)
    setError('')
    const answer = await previewInvoice(source, toInput(draft, values)).catch(() => null)
    if (answer?.ok) setPreview({ ...answer.value, previewedTerms: answer.value.terms })
    else setError(answer?.error ?? 'Could not build the preview. Try again in a minute.')
    setBusy(false)
  }

  async function send({ terms, previewedTerms }: Preview) {
    setBusy(true)
    setError('')
    const answer = await sendEventInvoice(source, {
      input: toInput(draft, values),
      terms,
      previewedTerms,
      sendKey,
      sendAnother: existing !== '',
    }).catch(() => null)
    setBusy(false)
    if (!answer?.ok) setError(answer?.error ?? SEND_FAILED)
    else if ('existing' in answer.value) setExisting(answer.value.existing)
    else onClose()
  }

  return (
    <div
      style={{ border: '1px solid var(--color-border)', padding: 16 }}
      // These inputs sit inside Payload's form, where Enter would save the page.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault()
        }
      }}
    >
      {preview ? (
        <PreviewStep
          preview={preview}
          recipient={`${values.recipientName} <${values.recipientEmail}>`}
          amount={formatCents(cents(values.rental))}
          onTerms={(terms) => setPreview({ ...preview, terms })}
        />
      ) : (
        <DetailsStep draft={draft} values={values} onChange={setValues} />
      )}
      {existing && (
        <p role="alert">
          This booking already has an invoice: {existing}. Press &ldquo;Send another&rdquo; only if
          the customer should get a second one.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div style={ROW}>
        {preview ? (
          <>
            <Button disabled={busy} onClick={() => void send(preview)} margin={false}>
              {existing ? 'Send another' : 'Send invoice'}
            </Button>
            <Button
              buttonStyle="secondary"
              disabled={busy}
              onClick={() => {
                setPreview(null)
                setExisting('')
                setError('')
              }}
              margin={false}
            >
              Back
            </Button>
          </>
        ) : (
          <Button disabled={busy} onClick={() => void showPreview()} margin={false}>
            Preview invoice
          </Button>
        )}
        <Button buttonStyle="secondary" disabled={busy} onClick={onClose} margin={false}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function DetailsStep({
  draft,
  values,
  onChange,
}: {
  draft: InvoiceDraft
  values: FormValues
  onChange: (values: FormValues) => void
}) {
  const { request, spaces, taproomName } = draft
  const space = spaces[values.spaceIndex]
  const change = (next: Partial<FormValues>) => onChange({ ...values, ...next })

  function input(label: string, key: 'recipientName' | 'recipientEmail' | 'company' | 'reason') {
    return (
      <label style={FIELD}>
        {label}
        <input
          style={{ ...CONTROL, width: 260 }}
          type={key === 'recipientEmail' ? 'email' : 'text'}
          value={values[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </label>
    )
  }

  function price(label: string, key: 'rental' | 'barMinimum') {
    return (
      <label style={FIELD}>
        {label}
        <input
          style={{ ...CONTROL, width: 130 }}
          type="number"
          min={0}
          step={0.01}
          value={values[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </label>
    )
  }

  return (
    <>
      <p>
        {taproomName}, {formatDate(request.date, 'full')}, {formatTime(request.startTime)} for{' '}
        {request.hours} hours, {request.guests} guests. To change these, cancel, edit and save the
        page, then start again.
      </p>
      <div style={ROW}>
        {input('Invoice to', 'recipientName')}
        {input('Email', 'recipientEmail')}
        {input('Company (optional)', 'company')}
      </div>
      <div style={ROW}>
        <label style={FIELD}>
          Space
          <select
            aria-label="Space"
            style={CONTROL}
            value={values.spaceIndex}
            onChange={(event) => {
              const spaceIndex = Number(event.target.value)
              change({ spaceIndex, ...pricesOf(spaces[spaceIndex]) })
            }}
          >
            <option value={-1} disabled>
              Choose…
            </option>
            {spaces.map(({ quote }, index) => (
              <option key={index} value={index}>
                {quote.space}
                {quote.spillover && ' with spillover'}
              </option>
            ))}
          </select>
        </label>
        {price('Rental ($)', 'rental')}
        {price('Bar minimum ($), blank for none', 'barMinimum')}
      </div>
      {space && <ReviewReasons reasons={space.reasons} />}
      <div style={ROW}>
        {input('Reason for a change from the quote', 'reason')}
        <label>
          <input
            type="checkbox"
            checked={values.outsideFoodApproved}
            onChange={(event) => change({ outsideFoodApproved: event.target.checked })}
          />{' '}
          Outside food is approved
        </label>
      </div>
    </>
  )
}

function PreviewStep({
  preview,
  recipient,
  amount,
  onTerms,
}: {
  preview: Preview
  recipient: string
  amount: string
  onTerms: (terms: string) => void
}) {
  return (
    <>
      <p>
        <strong>{preview.title}</strong>
        <br />
        To {recipient}
        <br />
        Venue Rental Fee: {amount}, due {formatDate(preview.dueDate, 'full')}
        <br />
        Card or Cash App Pay. Square emails the invoice, with reminders on the due date and 1 and 3
        days after.
      </p>
      <label style={FIELD}>
        Terms
        <textarea
          style={{ ...CONTROL, width: '100%', resize: 'vertical' }}
          rows={30}
          value={preview.terms}
          onChange={(event) => onTerms(event.target.value)}
        />
      </label>
    </>
  )
}

'use client'

/**
 * Shows a booking quote to staff: why it needs a look, each price line, and the
 * bar minimum. Used by the "Try a booking" calculator and, through
 * `InquiryQuote`, on an event inquiry.
 */
import { useField } from '@payloadcms/ui'
import { formatCents, type QuoteResult } from '@/lib/bookings/quote'

export function QuoteSummary({ quote, reasons }: QuoteResult) {
  return (
    <div>
      {reasons.length > 0 && (
        <>
          <strong>Needs staff review</strong>
          <ul>
            {reasons.map(({ code, message }) => (
              <li key={code}>{message}</li>
            ))}
          </ul>
        </>
      )}
      {quote && (
        <>
          <table>
            <tbody>
              {quote.lines.map(({ label, cents }) => (
                <tr key={label}>
                  <td style={{ paddingInlineEnd: 24 }}>{label}</td>
                  <td style={{ textAlign: 'right' }}>{formatCents(cents)}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" style={{ textAlign: 'left' }}>
                  Rental
                </th>
                <td style={{ textAlign: 'right' }}>
                  <strong>{formatCents(quote.rentalCents)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
          <p>
            Bar minimum:{' '}
            <strong>
              {quote.barMinimumCents === null ? 'none' : formatCents(quote.barMinimumCents)}
            </strong>
            {quote.barMinimumRules.length > 0 && ` (${quote.barMinimumRules.join('; ')})`}. Tab tax:{' '}
            {quote.tabTaxPercent}%.
          </p>
        </>
      )}
    </div>
  )
}

/** The price and review reasons saved with an inquiry when it arrived. */
export function InquiryQuote({ path }: { path: string }) {
  const { value } = useField<QuoteResult | null>({ path })
  if (!value) return null
  return (
    <section aria-label="Quote" style={{ marginBlock: 16 }}>
      <span className="field-label">Quote when this arrived</span>
      <QuoteSummary {...value} />
    </section>
  )
}

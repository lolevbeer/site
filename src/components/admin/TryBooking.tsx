'use client'

/**
 * "Try a booking" on Booking Rates: prices a made-up booking against the saved
 * rates and the real calendar, and lists every rule applied. Saves nothing.
 */
import { useEffect, useState } from 'react'
import { Button, useFormModified } from '@payloadcms/ui'
import { getActiveLocations, tryBooking, type SimpleLocation } from '@/src/actions/admin-data'
import type { BookingRequest, QuoteResult } from '@/lib/bookings/quote'
import { EVENT_INQUIRY_DRINKS, EVENT_INQUIRY_START_TIMES } from '@/lib/events/inquiry'
import { formatTime } from '@/lib/utils/formatters'
import { QuoteSummary } from './QuoteSummary'

const FIELD = { display: 'grid', gap: 4 }
// Payload's reset strips the borders from plain inputs.
const CONTROL = {
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  padding: '6px 8px',
}

export function TryBooking() {
  const unsaved = useFormModified()
  const [taprooms, setTaprooms] = useState<SimpleLocation[]>([])
  const [booking, setBooking] = useState<BookingRequest>({
    taproom: '',
    date: '',
    startTime: '17:00',
    hours: 3,
    guests: 30,
    drinks: 'host-tab',
    companyPaid: false,
    spillover: null,
  })
  const [result, setResult] = useState<QuoteResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getActiveLocations()
      .then(setTaprooms)
      .catch(() => setError('Could not load the taprooms. Reload the page to try again.'))
  }, [])

  function change(next: Partial<BookingRequest>) {
    setBooking((current) => ({ ...current, ...next }))
    setResult(null)
  }

  async function price() {
    setBusy(true)
    setError('')
    try {
      setResult(await tryBooking(booking))
    } catch {
      setResult(null)
      setError('Could not price this booking. Check every box is filled in and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      // These inputs sit inside Payload's form, where Enter would save the rates.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault()
          if (booking.taproom && booking.date && !busy) void price()
        }
      }}
    >
      {unsaved && <p>This uses the saved rates. Save first to try your changes.</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end' }}>
        <label style={FIELD}>
          Taproom
          <select
            aria-label="Taproom"
            style={CONTROL}
            value={booking.taproom}
            onChange={(event) => change({ taproom: event.target.value })}
          >
            <option value="">Choose…</option>
            {taprooms.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label style={FIELD}>
          Date
          <input
            type="date"
            style={CONTROL}
            value={booking.date}
            onChange={(event) => change({ date: event.target.value })}
          />
        </label>
        <label style={FIELD}>
          Start
          <select
            aria-label="Start"
            style={CONTROL}
            value={booking.startTime}
            onChange={(event) => change({ startTime: event.target.value })}
          >
            {EVENT_INQUIRY_START_TIMES.map((time) => (
              <option key={time} value={time}>
                {formatTime(time)}
              </option>
            ))}
          </select>
        </label>
        <label style={FIELD}>
          Hours
          <input
            type="number"
            style={{ ...CONTROL, width: 80 }}
            min={1}
            max={12}
            value={booking.hours || ''}
            onChange={(event) => change({ hours: Number(event.target.value) })}
          />
        </label>
        <label style={FIELD}>
          Guests
          <input
            type="number"
            style={{ ...CONTROL, width: 80 }}
            min={1}
            value={booking.guests || ''}
            onChange={(event) => change({ guests: Number(event.target.value) })}
          />
        </label>
        <label style={FIELD}>
          Drinks
          <select
            aria-label="Drinks"
            style={CONTROL}
            value={booking.drinks}
            onChange={(event) => change({ drinks: event.target.value as BookingRequest['drinks'] })}
          >
            {EVENT_INQUIRY_DRINKS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label style={FIELD}>
          Too big for the room
          <select
            aria-label="Too big for the room"
            style={CONTROL}
            value={String(booking.spillover)}
            onChange={(event) =>
              change({
                spillover: event.target.value === 'null' ? null : event.target.value === 'true',
              })
            }
          >
            <option value="null">Show both prices</option>
            <option value="true">Spill into the open taproom</option>
            <option value="false">Book the whole taproom</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={booking.companyPaid}
            onChange={(event) => change({ companyPaid: event.target.checked })}
          />{' '}
          Company paying
        </label>
        <Button
          onClick={() => void price()}
          disabled={busy || !booking.taproom || !booking.date}
          margin={false}
        >
          Get price
        </Button>
      </div>
      <div aria-live="polite" style={{ marginTop: 16 }}>
        {error && <p role="alert">{error}</p>}
        {result && result.reasons.length === 0 && <p>No staff review needed.</p>}
        {result && <QuoteSummary {...result} />}
      </div>
    </div>
  )
}

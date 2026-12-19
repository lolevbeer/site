/**
 * Unified formatting utilities
 * Consolidates all formatting functions used across the application
 */

import { Beer } from '@/lib/types/beer'
import type { DayOfWeek } from '@/lib/utils/payload-api'
import { getTodayEST } from '@/lib/utils/date'
import { countrySuffix } from '@/lib/utils/country-names'

/**
 * Time formatting utilities
 */
function convertTo12Hour(hour: number, mins: number): string {
  const ampm = hour >= 12 ? 'pm' : 'am'
  const hour12 = hour % 12 || 12
  // Drop :00 for times on the hour (e.g., "7pm" instead of "7:00pm")
  return mins === 0 ? `${hour12}${ampm}` : `${hour12}:${mins.toString().padStart(2, '0')}${ampm}`
}

export function formatTime(timeString: string, options: { timezone?: string } = {}): string {
  if (!timeString) return ''

  // Handle ISO date strings (e.g., "2000-01-01T23:00:00.000Z")
  // Payload stores time-only fields as ISO dates with a reference date
  if (timeString.includes('T') && timeString.includes(':')) {
    try {
      const date = new Date(timeString)
      if (!isNaN(date.getTime())) {
        // Format in the specified timezone (default to America/New_York for EST/EDT)
        const tz = options.timezone || 'America/New_York'
        const formatted = date.toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: tz,
        })
        // Convert to lowercase format (e.g., "7:00 PM" -> "7:00pm")
        // Drop :00 for times on the hour (e.g., "7:00pm" -> "7pm")
        return formatted
          .toLowerCase()
          .replace(/\s/g, '')
          .replace(/:00(am|pm)$/, '$1')
      }
    } catch {
      // Fall through to other parsing methods
    }
  }

  const match12h = timeString.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)/i)
  if (match12h) {
    const hour = (parseInt(match12h[1]) % 12) + (match12h[3].toLowerCase() === 'pm' ? 12 : 0)
    return convertTo12Hour(hour, parseInt(match12h[2] || '0'))
  }

  const match24h = timeString.match(/(\d{1,2}):(\d{2})/)
  if (match24h) {
    return convertTo12Hour(parseInt(match24h[1]), parseInt(match24h[2]))
  }

  // Handle 4-digit military time without colon (e.g., "2000" -> 8pm, "0800" -> 8am)
  const matchMilitary = timeString.match(/^(\d{2})(\d{2})$/)
  if (matchMilitary) {
    return convertTo12Hour(parseInt(matchMilitary[1]), parseInt(matchMilitary[2]))
  }

  return timeString.toLowerCase()
}

/**
 * One day's opening hours as the Google hours check writes them, e.g.
 * "4pm–10pm", or "Closed" when the day lacks an opening or closing time.
 * Shared by the nightly check and the admin's comparison with Google, so
 * both read the site's hours the same way.
 */
export function formatOpenHours(
  hours: { open?: string | null; close?: string | null } | null | undefined,
  timezone?: string | null,
): string {
  if (!hours?.open || !hours.close) return 'Closed'
  const options = { timezone: timezone || undefined }
  return `${formatTime(hours.open, options)}–${formatTime(hours.close, options)}`
}

/**
 * Agenda time for an event row or card, e.g. "7pm–10pm", or just "7pm" with no end.
 * Null when the start is missing or "TBD", so callers can drop the time entirely.
 */
export function formatTimeRange(time?: string | null, endTime?: string | null): string | null {
  if (!time || time.toLowerCase() === 'tbd') return null
  if (endTime && endTime.toLowerCase() !== 'tbd') {
    return `${formatTime(time)}–${formatTime(endTime)}`
  }
  return formatTime(time)
}

/**
 * Format an opening or closing time for an hours table, e.g. "11 AM", "9:30 PM".
 *
 * Deliberately separate from {@link formatTime}, which renders "11am" / "9:30pm"
 * for inline prose. Both conventions are in use — this one across the hours
 * tables in the footer, location cards, taproom landings, and beer map — so they stay
 * two named functions rather than one with a casing flag, and changing how
 * hours read becomes a decision made in one place.
 *
 * @param time ISO string (how Payload stores time-only fields) or `HH:mm`.
 * @param timezone IANA zone the ISO instant should be rendered in.
 */
export function formatHoursTime(
  time: string | null,
  timezone: string = 'America/New_York',
): string {
  if (!time) return ''

  // Payload stores time-only fields as full ISO dates.
  if (time.includes('T')) {
    const date = new Date(time)
    const minutes = date.getMinutes()
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: minutes === 0 ? undefined : '2-digit',
      hour12: true,
      timeZone: timezone,
    })
  }

  // HH:mm (legacy/fallback)
  const [hours, minutes] = time.split(':').map(Number)
  const ampm = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 || 12
  return minutes === 0
    ? `${displayHours} ${ampm}`
    : `${displayHours}:${minutes.toString().padStart(2, '0')} ${ampm}`
}

/** Capitalised English name for a day key, e.g. `monday` -> "Monday". */
export function getDayName(day: DayOfWeek): string {
  return day.charAt(0).toUpperCase() + day.slice(1)
}

/**
 * Date formatting utilities
 */

/**
 * Parse a date string in YYYY-MM-DD or ISO 8601 format without timezone conversion
 * This prevents dates from shifting due to timezone offsets
 * Handles both "2024-12-25" and "2024-12-25T00:00:00.000Z" formats
 */
export function parseLocalDate(dateString: string): Date {
  // Extract just the date portion (YYYY-MM-DD) from ISO strings
  const datePart = dateString.split('T')[0]
  const [year, month, day] = datePart.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function formatDate(
  dateString: string,
  format: 'short' | 'long' | 'full' = 'short',
): string {
  const date = parseLocalDate(dateString)

  switch (format) {
    case 'full':
      return date.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    case 'long':
      return date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'long',
        day: 'numeric',
      })
    case 'short':
    default:
      return date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })
  }
}

/**
 * Price formatting utilities
 */
export function formatPrice(price: number | undefined): string {
  if (!price) return ''
  return `$${price.toFixed(2).replace(/\.00$/, '')}`
}

/**
 * Parse a money value into a number, or `undefined` when there is nothing
 * usable to parse.
 *
 * Used by the menu display components, which receive prices as
 * loosely-formatted strings from a Payload `price` text field ("$5.00").
 * Currency symbols and thousands separators are stripped before parsing, so
 * "$1,200" reads as 1200.
 *
 * Numbers pass through (including 0, which is a real price), and
 * `null`/`undefined`/unparseable input yields `undefined` so callers can fall
 * back with `??`.
 */
export function parsePrice(price: string | number | null | undefined): number | undefined {
  if (price == null) return undefined
  const parsed = parseFloat(String(price).replace(/[$,]/g, ''))
  return isNaN(parsed) ? undefined : parsed
}

/**
 * Display a free-text price (Products.price, a menu item's sale price): a plain
 * number, with or without "$", reads like formatPrice ("4.5" → "$4.50"); any
 * other text shows as entered ("2 for $10"). Empty or 0 gives "", so callers
 * can hide the price.
 */
export function formatPriceText(price: string | undefined): string {
  const text = price?.trim() ?? ''
  return /^\$?\d+(\.\d+)?$/.test(text) ? formatPrice(parsePrice(text)) : text
}

/**
 * Beer-specific formatters
 */
export function formatAbv(abv: number, includeLabel = false): string {
  return `${abv.toFixed(1)}%${includeLabel ? ' ABV' : ''}`
}

/**
 * Format a rating value, removing trailing zeros
 * e.g., 4.00 → "4", 4.40 → "4.4", 4.25 → "4.25"
 * Returns empty string for 0 or falsy values
 */
export function formatRating(rating: number | null | undefined): string {
  if (!rating) return ''
  return rating.toFixed(2).replace(/\.?0+$/, '')
}

/**
 * Date comparison helpers for filtering events/schedules.
 * Uses America/New_York calendar days so SSR (UTC) and the taprooms agree.
 */
function dateKey(dateString: string): string {
  return dateString.split('T')[0]
}

/** The YYYY-MM-DD date `days` after `ymd`. */
export function addEstDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export function isToday(dateString: string): boolean {
  return dateKey(dateString) === getTodayEST()
}

export function isTomorrow(dateString: string): boolean {
  return dateKey(dateString) === addEstDays(getTodayEST(), 1)
}

/**
 * "Today", "Tomorrow", or the full date — the one day label used site-wide.
 * `today` comes from `useTodayEST()`; while it is `null` (server HTML and
 * hydration) the label is always the full date, so a page cached before
 * midnight never says "Today" about yesterday.
 */
export function formatDayLabel(dateString: string, today: string | null): string {
  const key = dateKey(dateString)
  if (key === today) return 'Today'
  if (today && key === addEstDays(today, 1)) return 'Tomorrow'
  return formatDate(dateString, 'full')
}

/** On or after `today`, which callers take from `useTodayEST()` (never a render-time date). */
export function isTodayOrFuture(dateString: string, today: string): boolean {
  return dateKey(dateString) >= today
}

export function getBeerSlug(beer: Pick<Beer, 'variant'>): string {
  return beer.variant.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

export function getBeerAvailability(beer: Beer): string {
  const items = [
    beer.availability.tap && `Tap ${beer.availability.tap}`,
    beer.availability.cansAvailable && 'Cans',
    beer.availability.singleCanAvailable && 'Singles',
  ].filter(Boolean)
  return items.length > 0 ? items.join(' • ') : 'Limited'
}

/**
 * Title-case a name (e.g., "GIANT EAGLE" → "Giant Eagle")
 */
export function capitalizeName(name: string): string {
  return name
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * Format an address from parts for display, omitting any missing fields. The country
 * name is appended outside the US (blank and `US` mean the US and add nothing).
 * Returns e.g. "123 Main St, Pittsburgh, PA 15201" or "47 High Street, Penge, United Kingdom"
 */
export function formatAddress(parts: {
  address?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
  country?: string | null
}): string {
  const segments: string[] = []
  if (parts.address) segments.push(parts.address)
  const cityState = [parts.city, parts.state].filter(Boolean).join(', ')
  const locale = [cityState, parts.zip].filter(Boolean).join(' ')
  if (locale) segments.push(locale)
  const country = countrySuffix(parts.country)
  if (country) segments.push(country)
  return segments.join(', ')
}

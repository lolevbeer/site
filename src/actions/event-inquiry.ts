'use server'

/**
 * Public private-event inquiry from /private-events. Validates, stores the row in the
 * `event-inquiries` staff inbox, then pings Slack #events and
 * emails events@ plus a receipt to the visitor in after() so a slow Slack or
 * email provider cannot stall the thank-you.
 *
 * Each inquiry is priced from the saved booking rates and stored with its quote
 * and review reasons. Visitors see prices only when they must pick between the
 * room plus the open taproom (spillover) and the whole taproom.
 *
 * Untrusted input: `unknown`. Honeypot spam and exact-content retries return
 * `{ ok: true }` without a write. Slack and email are best-effort.
 */

import { after } from 'next/server'
import { getPayload, type Payload } from 'payload'
import config from '@/src/payload.config'
import { logger } from '@/lib/utils/logger'
import { readServerEnvironment } from '@/lib/config/server-env'
import {
  readEventInquiryInput,
  validateEventInquiry,
  type EventInquiryErrors,
  type ValidatedEventInquiry,
} from '@/lib/events/inquiry'
import { buildEventInquirySlackMessage, eventInquirySlackChannel } from '@/lib/events/inquiry-slack'
import { sendEventInquiryEmails } from '@/lib/events/inquiry-email'
import { loadQuote, loadSpaceChoices } from '@/lib/bookings/load'
import type { BookingRequest, QuoteResult } from '@/lib/bookings/quote'
import { firstFieldError, PUBLIC_FORM_INCOMPLETE } from '@/lib/public-forms/fields'
import { isHoneypotFilled } from '@/lib/public-forms/honeypot'
import { clientIp } from '@/lib/public-forms/request-ip'
import { hashSubmitterIp } from '@/lib/public-forms/ip-hash'
import { savePublicForm } from '@/lib/public-forms/submission'
import { findActiveTaprooms } from '@/lib/public-forms/taprooms'
import { PUBLIC_FORM_IP_LIMIT_MESSAGE } from '@/lib/public-forms/rate-limit'
import { toESTDate } from '@/lib/utils/date'
import { notifyCollectionOnSlack } from '@/lib/slack/notify'

export type SubmitEventInquiryResult =
  { ok: true } | { ok: false; error: string; errors?: EventInquiryErrors; choices?: SpaceChoice[] }

export interface SpaceChoice {
  arrangement: 'spillover' | 'buyout'
  space: string
  /** The sentence to tick for spillover; '' otherwise. */
  spilloverTerms: string
  rentalCents: number
  barMinimumCents: number | null
}

function fail(
  error: string,
  errors?: EventInquiryErrors,
  choices?: SpaceChoice[],
): SubmitEventInquiryResult {
  return { ok: false, error, errors, choices }
}

function bookingRequest(taproomId: string, value: ValidatedEventInquiry): BookingRequest {
  return {
    taproom: taproomId,
    date: value.preferredDate,
    startTime: value.startTime,
    hours: Number.parseInt(value.duration, 10),
    guests: value.headcount,
    drinks: value.drinks,
    companyPaid: value.companyPaid === 'yes',
    spillover: value.arrangement ? value.arrangement === 'spillover' : null,
  }
}

/** Price the inquiry for staff. A failure is logged; it must never lose the inquiry. */
async function quoteInquiry(
  payload: Payload,
  request: BookingRequest,
): Promise<QuoteResult | undefined> {
  try {
    return await loadQuote(payload, request, { overrideAccess: true })
  } catch (error) {
    logger.error('Event inquiry quote failed', error)
    return undefined
  }
}

/** What the form shows for each space: no rates, rules or versions. Empty when there is no choice. */
async function findSpaceChoices(payload: Payload, request: BookingRequest): Promise<SpaceChoice[]> {
  try {
    const quotes = await loadSpaceChoices(payload, request, { overrideAccess: true })
    return quotes.map(({ space, spillover, spilloverTerms, rentalCents, barMinimumCents }) => ({
      arrangement: spillover ? 'spillover' : 'buyout',
      space,
      spilloverTerms: spilloverTerms ?? '',
      rentalCents,
      barMinimumCents,
    }))
  } catch (error) {
    logger.error('Event inquiry space choices failed', error)
    return []
  }
}

/**
 * Both prices when this party can use the room plus the open taproom or book the
 * whole taproom; otherwise an empty list. Public: it runs while the form is filled in.
 */
export async function getSpaceChoices(input: unknown): Promise<SpaceChoice[]> {
  const parsed = readEventInquiryInput(input)
  if (!parsed) return []
  const payload = await getPayload({ config })
  const taprooms = await findActiveTaprooms(payload)
  const result = validateEventInquiry(
    // Contact details are still blank at this point, and the price doesn't depend on them.
    { ...parsed, name: 'Guest', email: 'guest@example.com', phone: '', message: '' },
    undefined,
    taprooms.map((doc) => doc.slug),
  )
  if (!result.ok || result.spam) return []
  const taproom = taprooms.find((doc) => doc.slug === result.value.taproom)!
  return findSpaceChoices(payload, bookingRequest(taproom.id, result.value))
}

/** The visitor must pick a space, and tick the spillover sentence exactly as it reads now. */
function checkArrangement(
  value: ValidatedEventInquiry,
  choices: SpaceChoice[],
): EventInquiryErrors | null {
  if (choices.length === 0) return null
  const picked = choices.find(({ arrangement }) => arrangement === value.arrangement)
  if (!picked) return { arrangement: 'Choose a space.' }
  if (picked.spilloverTerms && picked.spilloverTerms !== value.spilloverTerms) {
    return { spilloverTerms: 'Tick the box to book this space.' }
  }
  return null
}

export async function submitEventInquiry(input: unknown): Promise<SubmitEventInquiryResult> {
  try {
    const parsed = readEventInquiryInput(input)
    if (!parsed) return fail(PUBLIC_FORM_INCOMPLETE)
    if (isHoneypotFilled(parsed.companyUrlHp)) return { ok: true }

    const ip = await clientIp()

    const payload = await getPayload({ config })
    const taprooms = await findActiveTaprooms(payload)
    const result = validateEventInquiry(
      parsed,
      undefined,
      taprooms.map((doc) => doc.slug),
    )
    if (result.ok && result.spam) return { ok: true }
    if (!result.ok) return fail(firstFieldError(result.errors), result.errors)

    const submitted = result.value
    const ipHash = hashSubmitterIp(ip, readServerEnvironment().payloadSecret)

    // The validator only accepts slugs from `taprooms`, so this always matches.
    const taproom = taprooms.find((doc) => doc.slug === submitted.taproom)!
    const choices = await findSpaceChoices(payload, bookingRequest(taproom.id, submitted))
    const errors = checkArrangement(submitted, choices)
    if (errors) return fail(firstFieldError(errors), errors, choices)
    // A pick left over from an earlier guest count means nothing once there is no choice,
    // and the spillover sentence only counts when spillover was picked.
    const arrangement = choices.length > 0 ? submitted.arrangement : ''
    const spilloverTerms = arrangement === 'spillover' ? submitted.spilloverTerms : ''
    const value = { ...submitted, arrangement, spilloverTerms }
    // Noon Eastern: a midnight-UTC day shows as the previous day in the
    // admin's dayOnly picker for Pittsburgh staff.
    const preferredDate = toESTDate(value.preferredDate).toISOString()

    const saved = await savePublicForm(
      payload,
      'event-inquiries',
      {
        status: 'new',
        name: value.name,
        email: value.email,
        phone: value.phone || undefined,
        preferredDate,
        flexibleDate: value.flexibleDate,
        otherDates: value.otherDates,
        startTime: value.startTime,
        duration: value.duration,
        drinks: value.drinks,
        companyPaid: value.companyPaid,
        companyName: value.companyName || undefined,
        foodPlan: value.foodPlan || undefined,
        headcount: value.headcount,
        occasion: value.occasion || undefined,
        taproom: taproom.id,
        message: value.message || undefined,
        arrangement: value.arrangement || undefined,
        spilloverTerms: value.spilloverTerms || undefined,
      },
      ipHash,
      async () => ({
        quote: await quoteInquiry(payload, bookingRequest(taproom.id, value)),
        spilloverAcceptedAt: value.spilloverTerms ? new Date().toISOString() : undefined,
      }),
    )
    if (saved.status === 'limited') return fail(PUBLIC_FORM_IP_LIMIT_MESSAGE)
    if (saved.status === 'duplicate') return { ok: true }
    const inquiry = { ...value, id: saved.doc.id, taproomName: taproom.name || value.taproom }

    after(() =>
      notifyCollectionOnSlack(payload, {
        collection: 'event-inquiries',
        id: inquiry.id,
        channel: eventInquirySlackChannel(),
        message: buildEventInquirySlackMessage(inquiry),
        failLog: 'Event inquiry Slack ping failed',
      }),
    )
    after(() => sendEventInquiryEmails(payload, inquiry))

    return { ok: true }
  } catch (error) {
    logger.error('Event inquiry submit failed', error)
    return fail('Could not send the inquiry. Try again in a minute.')
  }
}

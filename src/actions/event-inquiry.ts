'use server'

/**
 * Public private-event inquiry from /private-events. Validates, stores the row in the
 * `event-inquiries` staff inbox (never Events), then pings Slack #events and
 * emails events@ plus a receipt to the visitor in after() so a slow Slack or
 * email provider cannot stall the thank-you.
 *
 * Each inquiry is priced from the saved booking rates and stored with its quote
 * and review reasons. The visitor is not shown the price.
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
import { loadQuote } from '@/lib/bookings/load'
import type { QuoteResult } from '@/lib/bookings/quote'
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
  { ok: true } | { ok: false; error: string; errors?: EventInquiryErrors }

function fail(error: string, errors?: EventInquiryErrors): SubmitEventInquiryResult {
  return { ok: false, error, errors }
}

/** Price the inquiry for staff. A failure is logged; it must never lose the inquiry. */
async function quoteInquiry(
  payload: Payload,
  taproomId: string,
  value: ValidatedEventInquiry,
): Promise<QuoteResult | undefined> {
  try {
    return await loadQuote(
      payload,
      {
        taproom: taproomId,
        date: value.preferredDate,
        startTime: value.startTime,
        hours: Number.parseInt(value.duration, 10),
        guests: value.headcount,
        drinks: value.drinks,
        companyPaid: value.companyPaid === 'yes',
      },
      { overrideAccess: true },
    )
  } catch (error) {
    logger.error('Event inquiry quote failed', error)
    return undefined
  }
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

    const value = result.value
    const ipHash = hashSubmitterIp(ip, readServerEnvironment().payloadSecret)

    // The validator only accepts slugs from `taprooms`, so this always matches.
    const taproom = taprooms.find((doc) => doc.slug === value.taproom)!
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
      },
      ipHash,
      async () => ({ quote: await quoteInquiry(payload, taproom.id, value) }),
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

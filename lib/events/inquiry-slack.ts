/**
 * Slack #events ping for a private-event inquiry from /private-events.
 *
 * Every answer on the form, laid out to scan: a header with the guest's name,
 * one line of contact details, a two-column grid of the short answers, the
 * note in full at the bottom, and a link to the inbox row. Blank answers are
 * left out rather than shown as empty labels.
 */

import {
  clip,
  DEFAULT_SLACK_CHANNEL,
  escapeMrkdwn,
  field,
  isSlackChannel,
  slackPlainText,
} from '@/lib/slack/mrkdwn'
import {
  EVENT_INQUIRY_ARRANGEMENTS,
  EVENT_INQUIRY_DRINKS,
  EVENT_INQUIRY_DURATIONS,
  EVENT_INQUIRY_FOOD_PLANS,
  occasionAdminLabel,
  optionLabel,
} from '@/lib/events/inquiry'
import { eventInquiryAdminUrl, type EventInquiryNotice } from '@/lib/events/inquiry-email'
import { formatTime } from '@/lib/utils/formatters'

/**
 * Env channel for inquiry pings: `SLACK_EVENT_INQUIRY_CHANNEL`, else `#events`;
 * null when the env value is not a channel. Unlike job pings, it never falls
 * back to the donation channel, because these pings carry guest contact
 * details. Admin → Content → Slack Channels overrides it in `notifyCollectionOnSlack`.
 */
export function eventInquirySlackChannel(): string | null {
  const channel = process.env.SLACK_EVENT_INQUIRY_CHANNEL?.trim() || DEFAULT_SLACK_CHANNEL
  return isSlackChannel(channel) ? channel : null
}

/** Section text is capped at 3000 characters; leave room for the label. */
const NOTES_MAX = 2900

/** "Fri, Nov 20, 2026" for a YYYY-MM-DD day; the raw string if it does not parse. */
function formatSlackDay(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (!year || !month || !day || Number.isNaN(date.getTime())) return ymd
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** chat.postMessage body (minus channel) for a new private-event inquiry. */
export function buildEventInquirySlackMessage(input: EventInquiryNotice): {
  text: string
  parse: 'none'
  blocks: Array<Record<string, unknown>>
} {
  const { name, message } = input
  const day = formatSlackDay(input.preferredDate)
  const date = input.flexibleDate ? `${day} (flexible)` : day
  const occasion = occasionAdminLabel(input.occasion)
  const length = optionLabel(EVENT_INQUIRY_DURATIONS, input.duration)
  const time = `${formatTime(input.startTime)} for ${length}`

  // Short answers fill a two-column grid, paired so related answers sit side
  // by side; a blank answer drops out and the rest close up.
  const answers: Array<[string, string | undefined]> = [
    ['Date', date],
    ['Time', time],
    ['Taproom', input.taproomName],
    ['Guests', String(input.headcount)],
    ['Space', optionLabel(EVENT_INQUIRY_ARRANGEMENTS, input.arrangement)],
    ['Event type', occasion],
    ['Drinks', optionLabel(EVENT_INQUIRY_DRINKS, input.drinks)],
    ['Food', optionLabel(EVENT_INQUIRY_FOOD_PLANS, input.foodPlan)],
    ['Company paying', input.companyName],
    ['Also works', input.otherDates.map(formatSlackDay).join(' · ')],
  ]
  // Escaping blocks explicit mentions like <!here>; verbatim also stops Slack
  // from converting bare @here and URLs in visitor answers.
  const fields = answers
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([label, value]) => ({ ...field(label, value), verbatim: true }))

  const contact = input.phone ? `${input.email}   ·   ${input.phone}` : input.email
  const adminUrl = eventInquiryAdminUrl(input.id)

  const summary = [name, occasion, input.taproomName, date, `${input.headcount} guests`]
    .filter(Boolean)
    .join(' · ')

  return {
    text: escapeMrkdwn(clip(`Private event inquiry: ${summary}`, 280)),
    parse: 'none',
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: slackPlainText(`Private event inquiry: ${name}`, 140),
        },
      },
      { type: 'section', text: { type: 'plain_text', text: contact } },
      { type: 'section', fields },
      ...(message
        ? [
            {
              type: 'section',
              // Clip after escaping: `&` becomes `&amp;`, so clipping first
              // could still push the block past Slack's limit.
              text: {
                type: 'mrkdwn',
                verbatim: true,
                text: `*Notes*\n${clip(escapeMrkdwn(message), NOTES_MAX)}`,
              },
            },
          ]
        : []),
      {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: `<${adminUrl}|Open in Admin → Event Inquiries>` }],
      },
    ],
  }
}

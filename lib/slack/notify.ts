/**
 * Slack channel lookup for system pings, and the best-effort ping after a
 * public form write.
 *
 * `slackChannelFor` reads the channel set in Admin → Content → Slack Channels;
 * the nightly Google hours check (`src/jobs/check-google-hours.ts`) uses it too.
 * `notifyCollectionOnSlack` records success or failure on the inbox row, with
 * unfurls off so submitted text cannot fetch arbitrary URLs in Slack.
 */

import type { Payload } from 'payload'
import { logger } from '@/lib/utils/logger'
import { DEFAULT_SLACK_CHANNEL, isSlackChannel } from '@/lib/slack/mrkdwn'
import { slackApi } from '@/src/utils/slack-api'

const ADMIN_CHANNEL_FIELD = {
  'donation-requests': 'donations',
  'job-applications': 'jobs',
  'event-inquiries': 'eventInquiries',
  'event-invoices': 'eventInquiries',
} as const

/**
 * The channel set in Admin → Content → Slack Channels for `field`:
 * - a valid setting returns that channel;
 * - a blank setting returns `fallback`;
 * - an invalid or unreadable setting returns `fallback` too, except for
 *   `eventInquiries`, which returns null. Those pings carry guest contact
 *   details, so a typo or a failed read never reroutes them.
 */
export async function slackChannelFor(
  payload: Payload,
  field: (typeof ADMIN_CHANNEL_FIELD)[keyof typeof ADMIN_CHANNEL_FIELD] | 'hours',
  fallback: string | null = DEFAULT_SLACK_CHANNEL,
): Promise<string | null> {
  try {
    const settings = await payload.findGlobal({
      slug: 'site-content',
      depth: 0,
      select: { slackChannels: true },
      overrideAccess: true,
    })
    const channel = settings.slackChannels?.[field]?.trim()
    if (!channel) return fallback
    if (isSlackChannel(channel)) return channel
  } catch (error) {
    logger.error('Slack channel settings read failed', error)
  }
  return field === 'eventInquiries' ? null : fallback
}

export async function notifyCollectionOnSlack(
  payload: Payload,
  args: {
    collection: keyof typeof ADMIN_CHANNEL_FIELD
    id: string | number
    channel: string | null
    message: { text: string; blocks: Array<Record<string, unknown>> }
    failLog: string
  },
): Promise<void> {
  try {
    const channel = await slackChannelFor(
      payload,
      ADMIN_CHANNEL_FIELD[args.collection],
      args.channel,
    )
    let slackError: string | null = null
    if (!channel) {
      slackError = 'Slack channel invalid or unreadable'
    } else {
      const posted = await slackApi('chat.postMessage', {
        channel,
        unfurl_links: false,
        unfurl_media: false,
        ...args.message,
      })
      if (!posted) slackError = `Slack ping to ${channel} failed`
    }
    // Sets these two fields only. `payload.update` writes the whole row back, and would
    // undo anything saved while Slack was answering.
    await payload.db.updateOne({
      collection: args.collection,
      id: args.id,
      data: slackError
        ? { slackError }
        : { slackNotifiedAt: new Date().toISOString(), slackError: null },
    })
    if (slackError) logger.error(`${args.failLog}: ${slackError}`)
  } catch (error) {
    logger.error(`${args.failLog} after()`, error)
  }
}

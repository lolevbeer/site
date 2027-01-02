/**
 * Square invoice webhooks. Only a signal: the body names the invoice, and its
 * state is fetched from Square (lib/bookings/track-invoice.ts). A failure
 * answers 500, so Square sends the event again. Returns 503 while Square is not
 * configured. Subscribe to every `invoice.*` event.
 * https://developer.squareup.com/reference/square/invoices-api/webhooks
 */
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@/src/payload.config'
import { trackInvoice } from '@/lib/bookings/track-invoice'
import { isSquareSignature, squareConfig } from '@/lib/square/client'
import { logger } from '@/lib/utils/logger'

export async function POST(request: Request): Promise<NextResponse> {
  const square = squareConfig()
  if (!square) return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 })

  // Square signs the raw body: re-serialized JSON would not match.
  const rawBody = await request.text()
  if (!isSquareSignature(square, rawBody, request.headers.get('x-square-hmacsha256-signature'))) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  // The signature proves Square sent this body, so it is trusted JSON.
  const { type, data } = JSON.parse(rawBody) as { type?: string; data?: { id?: string } }
  if (!type?.startsWith('invoice.') || !data?.id) return NextResponse.json({ ok: true })

  try {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'event-invoices',
      where: {
        environment: { equals: square.environment },
        squareInvoiceId: { equals: data.id },
      },
      limit: 1,
      depth: 0,
      // eslint-disable-next-line no-restricted-syntax -- system: signed Square webhook, no user
      overrideAccess: true,
    })
    // Invoices made in Square itself are not ours to track.
    if (docs[0]) await trackInvoice(payload, square, docs[0])
    return NextResponse.json({ ok: true })
  } catch (error) {
    logger.error('Square webhook failed', error)
    return NextResponse.json({ error: 'Could not update the invoice' }, { status: 500 })
  }
}

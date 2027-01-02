/**
 * Daily check for webhooks that never arrived (vercel.json, 11:00 UTC). Asks
 * Square about every open invoice, and about paid ones whose date hasn't
 * passed: those may still need their event booked, or have been refunded.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@/src/payload.config'
import { OPEN_INVOICE_STATUSES } from '@/lib/bookings/invoice-status'
import { trackInvoice } from '@/lib/bookings/track-invoice'
import { squareConfig } from '@/lib/square/client'
import { getTodayEST } from '@/lib/utils/date'
import { logger } from '@/lib/utils/logger'
import { isCronRequest } from '../authorize'

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const square = squareConfig()
  if (!square) return NextResponse.json({ success: true, skipped: 'Square is not configured' })

  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'event-invoices',
    where: {
      environment: { equals: square.environment },
      squareInvoiceId: { exists: true },
      or: [
        { status: { in: OPEN_INVOICE_STATUSES } },
        { status: { equals: 'PAID' }, 'booking.date': { greater_than_equal: getTodayEST() } },
      ],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })

  let failed = 0
  for (const invoice of docs) {
    try {
      await trackInvoice(payload, square, invoice)
    } catch (error) {
      // One bad invoice must not stop the rest.
      failed++
      logger.error('Invoice check failed', error)
    }
  }
  return NextResponse.json(
    { success: failed === 0, checked: docs.length, failed },
    { status: failed === 0 ? 200 : 503 },
  )
}

export const maxDuration = 300

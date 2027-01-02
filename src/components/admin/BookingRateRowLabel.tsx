'use client'

/** Heads each Booking Rates row with its name, so collapsed spaces can be told apart. */
import { useRowLabel } from '@payloadcms/ui'

export function BookingRateRowLabel() {
  const { data, rowNumber } = useRowLabel<{ name?: string }>()
  return <span>{data?.name || `New row ${(rowNumber ?? 0) + 1}`}</span>
}

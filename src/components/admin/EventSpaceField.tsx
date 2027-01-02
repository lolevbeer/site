'use client'

/**
 * "Space" on a private event: the rooms in Booking Rates at the event's taproom.
 * New bookings are checked against it, so a semi-private event leaves the tables
 * free. Blank holds the whole taproom.
 */
import { useEffect, useState } from 'react'
import { SelectInput, useField, useFormFields } from '@payloadcms/ui'
import { getBookingSpaces, type BookingSpaceOption } from '@/src/actions/admin-data'

export function EventSpaceField({ path, readOnly }: { path: string; readOnly?: boolean }) {
  const { value, setValue } = useField<string | null>({ path })
  const taproom = useFormFields(([fields]) => fields.location?.value)
  const [spaces, setSpaces] = useState<BookingSpaceOption[]>([])

  useEffect(() => {
    // Staff who can open an event but not the rates still see the saved name.
    getBookingSpaces()
      .then(setSpaces)
      .catch(() => {})
  }, [])

  const names = spaces.filter((space) => space.taproom === taproom).map(({ name }) => name)
  // Keep a saved name that has since been renamed, so staff can see and change it.
  if (value && !names.includes(value)) names.push(value)

  return (
    <SelectInput
      path={path}
      name={path}
      label="Space"
      description="Leave blank to hold the whole taproom."
      options={names.map((name) => ({ label: name, value: name }))}
      value={value ?? undefined}
      readOnly={readOnly}
      onChange={(option) => setValue(Array.isArray(option) ? null : (option?.value ?? null))}
    />
  )
}

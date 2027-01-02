/** Booking Rates: who can see them, name checks, every version kept, and the seed migration. */
import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { BookingRates } from '@/src/globals/BookingRates'
import { EventInquiries } from '@/src/collections/EventInquiries'
import type { User } from '@/src/payload-types'
import { findPayloadField } from '../helpers/payload-fields'
import { runSeed } from '../helpers/booking-rates'

const allowed = (rule: unknown, roles?: string[]) =>
  (rule as (args: unknown) => unknown)({ req: { user: roles ? ({ roles } as User) : null } })

function validate(fields: Field[], name: string, value: unknown, data: object = {}) {
  const field = findPayloadField(fields, name) as unknown as {
    validate: (value: unknown, options: unknown) => unknown
  }
  return field.validate(value, {
    data,
    req: { t: (key: string) => key, payload: { config: {} } },
    hasMany: false,
  })
}

describe('access', () => {
  it.each(['read', 'readVersions', 'update'] as const)('%s is for event managers', (operation) => {
    const rule = BookingRates.access?.[operation]
    expect(allowed(rule, ['admin'])).toBe(true)
    expect(allowed(rule, ['event-manager'])).toBe(true)
    expect(allowed(rule, ['bartender'])).toBe(false)
    expect(allowed(rule)).toBe(false)
  })

  it('keeps every version', () => {
    expect(BookingRates.versions).toEqual({ max: 0 })
  })
})

describe('space names', () => {
  const spaces = [{ name: 'Patio' }, { name: 'Loft' }]
  it('must be unique', () => {
    expect(validate(BookingRates.fields, 'spaces', spaces)).toBe(true)
    expect(validate(BookingRates.fields, 'spaces', [...spaces, { name: 'Loft' }])).toContain('Loft')
  })
})

describe('price override', () => {
  it('needs a reason, and only when a price changed', () => {
    const check = (value: string, data: object) =>
      validate(EventInquiries.fields, 'overrideReason', value, data)
    expect(check('', {})).toBe(true)
    expect(check(' ', { overrideRental: 300 })).toBe('Say why the price is different.')
    expect(check('', { overrideBarMinimum: 0 })).toBe('Say why the price is different.')
    expect(check('Repeat customer', { overrideRental: 300 })).toBe(true)
  })
})

describe('seed migration', () => {
  it('leaves rates staff already saved alone', async () => {
    const existing = { spaces: [{ name: 'Patio' }] } as Parameters<typeof runSeed>[0]
    expect(await runSeed(existing)).not.toHaveBeenCalled()
  })

  it('stops before writing when a taproom is missing', async () => {
    await expect(runSeed({}, [{ id: 'x', slug: 'lawrenceville' }])).rejects.toThrow('zelienople')
  })
})

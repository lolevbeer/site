import { act, cleanup, renderHook } from '@testing-library/react'
import { withNuqsTestingAdapter } from 'nuqs/adapters/testing'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { LocationProvider, useLocationContext } from '@/components/location/location-provider'
import { LOCATION_STORAGE_KEY } from '@/lib/config/locations'
import type { PayloadLocation } from '@/lib/types/location'

const locations = [
  { id: 'lawrenceville', slug: 'lawrenceville', name: 'Lawrenceville', active: true },
  {
    id: 'zelienople',
    slug: 'zelienople',
    name: 'Zelienople',
    active: true,
    aliases: ['old-zelienople'],
  },
] as PayloadLocation[]

/** The location state as pages get it: LocationProvider, with `?loc=` read by its URL sync. */
function renderLocation(searchParams = '') {
  const Nuqs = withNuqsTestingAdapter({ searchParams, hasMemory: true })
  return renderHook(() => useLocationContext(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <Nuqs>
        <LocationProvider locations={locations}>{children}</LocationProvider>
      </Nuqs>
    ),
  })
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('LocationProvider location state', () => {
  it('lets a direct selection replace a location preset from the URL', () => {
    const { result } = renderLocation('?loc=lawrenceville')

    act(() => result.current.setLocation('zelienople'))

    expect(result.current.currentLocation).toBe('zelienople')
    expect(localStorage.getItem(LOCATION_STORAGE_KEY)).toBe('zelienople')
  })

  it('resolves ?loc=<alias> to the current slug and stores that', () => {
    const { result } = renderLocation('?loc=old-zelienople')
    expect(result.current.currentLocation).toBe('zelienople')
    expect(localStorage.getItem(LOCATION_STORAGE_KEY)).toBe('zelienople')
  })

  it('setLocation with an alias stores the current slug', () => {
    const { result } = renderLocation()
    act(() => result.current.setLocation('old-zelienople'))
    expect(localStorage.getItem(LOCATION_STORAGE_KEY)).toBe('zelienople')
  })
})

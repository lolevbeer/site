/**
 * Location Context Provider
 * Provides global location state management throughout the application
 * Locations are dynamically loaded from the database
 */

'use client'

import React, { createContext, useContext, ReactNode, useEffect, Suspense } from 'react'
import { useQueryState, parseAsString } from 'nuqs'
import type { PayloadLocation } from '@/lib/types/location'
import {
  publishUrlLocation,
  registerUrlLocationSetter,
  useLocationWithoutUrl,
  type UseLocationReturn,
} from '@/lib/hooks/use-location'

const LocationContext = createContext<UseLocationReturn | null>(null)

interface LocationProviderProps {
  children: ReactNode
  /** Locations fetched from the database (passed from server) */
  locations: PayloadLocation[]
}

/**
 * Reads `?loc=` inside its own Suspense boundary. The page body is a sibling,
 * so a search-param bailout does not drop the document HTML.
 */
function LocationUrlSync() {
  const [urlLocation, setUrlLocation] = useQueryState('loc', parseAsString)

  useEffect(() => {
    publishUrlLocation(urlLocation)
  }, [urlLocation])

  useEffect(() => {
    return registerUrlLocationSetter((value) => {
      void setUrlLocation(value)
    })
  }, [setUrlLocation])

  return null
}

/**
 * Location state for the public site. `?loc=` is read in a nested Suspense
 * boundary so the page body still prerenders. This component does not call
 * useSearchParams; LocationUrlSync is a sibling of `children`.
 */
export function LocationProvider({ children, locations }: LocationProviderProps) {
  const locationState = useLocationWithoutUrl(locations)

  return (
    <LocationContext.Provider value={locationState}>
      <Suspense fallback={null}>
        <LocationUrlSync />
      </Suspense>
      {children}
    </LocationContext.Provider>
  )
}

/**
 * Hook to use the location context
 * Throws error if used outside of LocationProvider
 */
export function useLocationContext(): UseLocationReturn {
  const context = useContext(LocationContext)

  if (!context) {
    throw new Error('useLocationContext must be used within a LocationProvider')
  }

  return context
}

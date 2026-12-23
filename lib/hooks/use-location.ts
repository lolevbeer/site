/**
 * Custom hook for location state management
 * Provides location state with localStorage persistence, URL sync, and helper functions
 * Locations are now dynamically loaded from the database
 */

'use client'

import { useEffect, useCallback, useMemo, useSyncExternalStore } from 'react'
import { useIsHydrated } from '@/lib/hooks/use-is-hydrated'
import {
  type PayloadLocation,
  type LocationSlug,
} from '@/lib/types/location'
import {
  LOCATION_STORAGE_KEY,
  getDefaultLocationSlug,
  findLocationBySlug,
} from '@/lib/config/locations'

export interface UseLocationReturn {
  /** Current selected location slug */
  currentLocation: LocationSlug
  /** Current location data from Payload */
  currentLocationData: PayloadLocation | null
  /** All available locations */
  locations: PayloadLocation[]
  /** Set the current location and persist to localStorage */
  setLocation: (slug: LocationSlug) => void
  /** Switch to the next location */
  cycleLocation: () => void
  /** Whether we're on the client (hydration check) */
  isClient: boolean
}

/**
 * localStorage is treated as the store of record for the location preference
 * rather than being copied into React state on mount. Copying meant a
 * setState inside an effect (flagged by react-hooks/set-state-in-effect) and
 * a duplicate source of truth; subscribing keeps the selection derived, and
 * picks up changes from other tabs for free.
 */
const storageListeners = new Set<() => void>()

function subscribeToStoredLocation(listener: () => void): () => void {
  storageListeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    storageListeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function getStoredLocationSnapshot(): string | null {
  try {
    return localStorage.getItem(LOCATION_STORAGE_KEY)
  } catch (error) {
    console.warn('Failed to read location from localStorage:', error)
    return null
  }
}

/** The server has no preference, so SSR and the hydration render agree. */
function getStoredLocationServerSnapshot(): string | null {
  return null
}

/**
 * `loc` query value, published by LocationUrlSync. The provider reads this
 * store instead of calling useSearchParams, so the page HTML can prerender.
 * Server snapshot is null: the first client render matches the document.
 */
let publishedUrlLocation: string | null = null
const urlLocationListeners = new Set<() => void>()
const urlLocationSetters = new Set<(value: string | null) => void>()

function subscribeToUrlLocation(listener: () => void): () => void {
  urlLocationListeners.add(listener)
  return () => urlLocationListeners.delete(listener)
}

function getUrlLocationSnapshot(): string | null {
  return publishedUrlLocation
}

function getUrlLocationServerSnapshot(): string | null {
  return null
}

/** Called by the suspended URL sync after nuqs resolves `loc`. */
export function publishUrlLocation(value: string | null): void {
  if (publishedUrlLocation === value) return
  publishedUrlLocation = value
  urlLocationListeners.forEach((listener) => listener())
}

/** Lets a location change clear `?loc=` without the provider calling nuqs. */
export function registerUrlLocationSetter(setter: (value: string | null) => void): () => void {
  urlLocationSetters.add(setter)
  return () => urlLocationSetters.delete(setter)
}

function writeUrlLocation(value: string | null): void {
  publishUrlLocation(value)
  urlLocationSetters.forEach((setter) => setter(value))
}

/**
 * Save location preference to localStorage
 */
function saveLocationToStorage(slug: LocationSlug): void {
  if (typeof window === 'undefined') {
    return
  }

  try {
    localStorage.setItem(LOCATION_STORAGE_KEY, slug)
  } catch (error) {
    console.warn('Failed to save location to localStorage:', error)
  }
  // `storage` only fires in other tabs, so notify this one directly.
  storageListeners.forEach((listener) => listener())
}

/** Current slug (or id) for a slug, id, or alias; null when nothing matches. */
function canonicalSlug(locations: PayloadLocation[], value: string): LocationSlug | null {
  const location = findLocationBySlug(locations, value)
  return location ? location.slug || location.id : null
}

/** Location state for a `loc` query value; `setUrlLocation` clears or replaces it. */
function useLocationState(
  locations: PayloadLocation[],
  urlLocation: string | null,
  setUrlLocation: (value: string | null) => void,
): UseLocationReturn {
  const defaultSlug = useMemo(() => getDefaultLocationSlug(locations), [locations])
  const isClient = useIsHydrated()

  const storedLocation = useSyncExternalStore(
    subscribeToStoredLocation,
    getStoredLocationSnapshot,
    getStoredLocationServerSnapshot,
  )

  // Priority: URL param > localStorage > default. Derived rather than held in
  // state, so selecting a location is a single write to storage and every
  // consumer re-derives from it. A former slug (alias) resolves to the
  // location's current slug, so `?loc=<old-slug>` keeps working after a rename.
  const urlSlug = useMemo(
    () => (urlLocation ? canonicalSlug(locations, urlLocation) : null),
    [locations, urlLocation],
  )
  const currentLocation = useMemo<LocationSlug>(() => {
    if (locations.length === 0) return defaultSlug
    if (urlSlug) return urlSlug
    return (storedLocation && canonicalSlug(locations, storedLocation)) || defaultSlug
  }, [locations, urlSlug, storedLocation, defaultSlug])

  // Persist a location supplied via the URL so it survives the next visit.
  // A write to an external system is what effects are for.
  useEffect(() => {
    if (urlSlug) saveLocationToStorage(urlSlug)
  }, [urlSlug])

  // Get current location data
  const currentLocationData = useMemo(
    () => findLocationBySlug(locations, currentLocation) || null,
    [locations, currentLocation],
  )

  // Set location with persistence. Clear any URL preset so it cannot keep
  // overriding the visitor's direct selection.
  const setLocation = useCallback(
    (slug: LocationSlug) => {
      // An alias stores the location's current slug, like `?loc=<alias>`.
      const current = canonicalSlug(locations, slug)
      if (!current) return
      void setUrlLocation(null)
      // Writing to storage notifies subscribers, and `currentLocation` derives
      // from that — there is no separate copy in state to keep in step.
      saveLocationToStorage(current)
    },
    [locations, setUrlLocation],
  )

  // Cycle to next location
  const cycleLocation = useCallback(() => {
    const activeLocations = locations.filter((loc) => loc.active !== false)
    if (activeLocations.length <= 1) return

    const currentIndex = activeLocations.findIndex(
      (loc) => loc.slug === currentLocation || loc.id === currentLocation,
    )
    const nextIndex = (currentIndex + 1) % activeLocations.length
    const nextSlug = activeLocations[nextIndex].slug || activeLocations[nextIndex].id
    setLocation(nextSlug)
  }, [locations, currentLocation, setLocation])

  return {
    currentLocation,
    currentLocationData,
    locations,
    setLocation,
    cycleLocation,
    isClient,
  }
}

/**
 * Location state whose URL value is a store updated by LocationUrlSync, so the
 * page body is in the prerendered HTML.
 */
export function useLocationWithoutUrl(locations: PayloadLocation[] = []): UseLocationReturn {
  const urlLocation = useSyncExternalStore(
    subscribeToUrlLocation,
    getUrlLocationSnapshot,
    getUrlLocationServerSnapshot,
  )
  return useLocationState(locations, urlLocation, writeUrlLocation)
}

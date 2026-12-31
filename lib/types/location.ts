/**
 * Location type definitions for the brewery website
 * Locations are now dynamically loaded from the database
 */

import type { Location as BasePayloadLocation } from '@/src/payload-types';

/**
 * Extended Payload Location type
 * coordinates is now a point field: [longitude, latitude]
 */
export type PayloadLocation = BasePayloadLocation;

/**
 * Location slug type - string identifier from database
 */
export type LocationSlug = string;

/**
 * Location filter type - includes 'all' for showing all locations
 */
export type LocationFilter = LocationSlug | 'all';

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

export type Weekday = (typeof WEEKDAYS)[number]

/** Indexable by `Date.getDay()` (0 = Sunday). `WEEKDAYS` starts on Monday. */
export const WEEKDAYS_FROM_SUNDAY: Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]

/**
 * Daily hours interface
 */
export interface DayHours {
  /** Opening time (24-hour format: "HH:mm") */
  open: string;
  /** Closing time (24-hour format: "HH:mm") */
  close: string;
  /** Whether the location is closed this day */
  closed?: boolean;
}

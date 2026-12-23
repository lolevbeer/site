/**
 * Food vendor and schedule type definitions
 */

import type { LocationSlug } from './location';

/**
 * Days of the week enum
 */
export enum DayOfWeek {
  SUNDAY = 'Sunday',
  MONDAY = 'Monday',
  TUESDAY = 'Tuesday',
  WEDNESDAY = 'Wednesday',
  THURSDAY = 'Thursday',
  FRIDAY = 'Friday',
  SATURDAY = 'Saturday',
}

/**
 * Food vendor schedule interface
 */
export interface FoodVendorSchedule {
  /** Vendor name */
  vendor: string;
  /** Date of service (YYYY-MM-DD format) */
  date: string;
  /** Service time range (e.g., "4-9pm") */
  time: string;
  /** Vendor website or social media link */
  site?: string;
  /** Vendor logo URL */
  logoUrl?: string;
  /** Day of the week */
  day: DayOfWeek;
  /** Start time (24-hour format) */
  start: string;
  /** End time (24-hour format) */
  finish: string;
  /** Week number of the year */
  week?: string;
  /** Day number (1-7, where 1 is Sunday) */
  dayNumber: number;
  /** Location where vendor will be */
  location: LocationSlug;
  /** Location display name */
  locationName?: string;
  /** Special notes or announcements */
  notes?: string;
  /** Whether this is a special event */
  specialEvent?: boolean;
  /** Estimated capacity/servings */
  capacity?: number;
}

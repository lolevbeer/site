/**
 * Event type definitions for brewery events
 */

import type { LocationSlug } from './location';

/**
 * Event types/categories
 */
export enum EventType {
  SPECIAL_EVENT = 'special_event',
  RECURRING = 'recurring',
}

/**
 * Event status
 */
export enum EventStatus {
  SCHEDULED = 'scheduled',
  CANCELLED = 'cancelled',
  POSTPONED = 'postponed',
  SOLD_OUT = 'sold_out',
  COMPLETED = 'completed',
  DRAFT = 'draft',
}

/**
 * Base event interface
 */
export interface BaseEvent {
  id?: string;
  title: string;
  description?: string;
  date: string;
  time: string;
  endTime?: string;
  attendees?: number;
  site?: string;
  type: EventType;
  status: EventStatus;
  location: LocationSlug;
}

/**
 * Brewery event interface
 */
export interface BreweryEvent extends BaseEvent {
  vendor: string;
  end?: string | number;
  tags?: ('music' | 'utensils' | 'puzzle' | 'sports' | 'beer-release' | 'mic-vocal')[];
  image?: string;
  /** Public one-line summary (the CMS description is staff-only). */
  summary?: string;
  price?: string;
  ageRestriction?: string;
  requirements?: string[];
  locationName?: string;
}

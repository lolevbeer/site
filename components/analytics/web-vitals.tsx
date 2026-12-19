'use client'

import { useReportWebVitals } from 'next/web-vitals'
import { trackEvent } from '@/lib/analytics/events'

// Keep the callback stable across navigations. Never forward the raw entries:
// they may include resource URLs, DOM elements or interaction targets.
const reportVital: Parameters<typeof useReportWebVitals>[0] = ({
  name,
  value,
  rating,
  navigationType,
}) => {
  trackEvent(`web_vital_${name.toLowerCase()}`, {
    value: Math.round(name === 'CLS' ? value * 1000 : value),
    rating,
    navigation_type: navigationType,
    non_interaction: true,
  })
}

export function WebVitals() {
  useReportWebVitals(reportVital)
  return null
}

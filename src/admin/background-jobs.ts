import type { Field } from 'payload'
import type { PayloadJob } from '@/src/payload-types'

type Run = Pick<PayloadJob, 'completedAt' | 'hasError' | 'error' | 'processingUntil' | 'waitUntil'>

/** The rollback-only processing boolean is not the worker's current lease. */
export function jobStatus(job: Run, now = Date.now()) {
  if (job.hasError) {
    const error = job.error
    if (error && typeof error === 'object' && 'cancelled' in error && error.cancelled) {
      return 'Cancelled'
    }
    return 'Failed'
  }
  if (job.completedAt) return 'Completed'
  if (job.processingUntil && Date.parse(job.processingUntil) > now) return 'Running'
  if (job.waitUntil && Date.parse(job.waitUntil) > now) return 'Scheduled'
  return 'Queued'
}

const taskLabels: Record<string, string> = {
  checkGoogleHours: 'Google hours',
  checkReviewPhotos: 'Untappd review photos',
  syncUntappdRatings: 'Untappd ratings',
  schedulePublish: 'Scheduled publish',
  inline: 'Inline task',
}

/** Regroup Payload's own fields without replacing the queue's validation or indexes. */
export function backgroundJobFields(defaultFields: Field[]): Field[] {
  const task: Field[] = []
  const dates: Field[] = []
  const details: Field[] = []
  const log: Field[] = []

  // Payload nests its execution fields under one unnamed Status tab.
  const fields = defaultFields.flatMap((field) =>
    field.type === 'tabs' ? field.tabs.flatMap((tab) => tab.fields) : field,
  )
  for (const field of fields) {
    if (field.type === 'select' && field.name === 'taskSlug') {
      task.unshift({
        ...field,
        label: 'Task',
        options: field.options.map((option) =>
          typeof option === 'string'
            ? { value: option, label: taskLabels[option] ?? option }
            : option,
        ),
        admin: { ...field.admin, position: undefined },
      })
    } else if (field.type === 'text' && field.name === 'queue') {
      task.push({ ...field, admin: { ...field.admin, position: undefined } })
    } else if (field.type === 'number' && field.name === 'totalTried') {
      task.push({ ...field, label: 'Attempts' })
    } else if (field.type === 'date') {
      dates.push({
        ...field,
        admin: {
          ...field.admin,
          position: undefined,
          condition: (data) => Boolean(data[field.name]),
          date: { pickerAppearance: 'dayAndTime', displayFormat: 'MMM d, yyyy h:mm a' },
        },
      })
    } else if (field.type === 'array' && field.name === 'log') {
      log.push({ ...field, admin: { ...field.admin, initCollapsed: true } })
    } else if (field.type === 'json' && field.name === 'error') {
      details.unshift(field)
    } else if (field.type === 'text' && field.name === 'concurrencyKey') {
      details.push({ ...field, admin: { ...field.admin, position: undefined } })
    } else {
      details.push(field)
    }
  }

  return [
    {
      name: 'runStatus',
      type: 'ui',
      label: 'Status',
      admin: {
        components: {
          Field: '@/src/components/admin/JobStatus#JobSummary',
          Cell: '@/src/components/admin/JobStatus#JobStatusCell',
        },
      },
    },
    { type: 'row', fields: task },
    {
      type: 'row',
      admin: {
        condition: (data) => Boolean(data.completedAt || data.waitUntil || data.processingUntil),
      },
      fields: dates,
    },
    ...log,
    { type: 'collapsible', label: 'Run data', admin: { initCollapsed: true }, fields: details },
  ]
}

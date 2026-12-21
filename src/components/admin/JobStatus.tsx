import { DateCell, DefaultCell, Pill } from '@payloadcms/ui'
import type { DefaultServerCellComponentProps, UIFieldServerProps } from 'payload'
import { jobStatus } from '@/src/admin/background-jobs'

const colors = {
  Failed: 'error',
  Cancelled: 'warning',
  Completed: 'success',
  Running: 'dark',
  Scheduled: 'light',
  Queued: 'light',
} as const

function Status({ status }: { status: keyof typeof colors }) {
  return (
    <Pill pillStyle={colors[status]} size="small">
      {status}
    </Pill>
  )
}

export function JobStatusCell({
  rowData,
  link,
  linkURL,
  collectionSlug,
}: DefaultServerCellComponentProps) {
  const status = jobStatus(rowData)
  if (!link) {
    return (
      <>
        <Status status={status} />{' '}
        {status === 'Scheduled' && (
          <DateCell
            collectionSlug={collectionSlug}
            field={{ name: 'waitUntil', type: 'date' }}
            cellData={rowData.waitUntil}
            rowData={rowData}
          />
        )}
      </>
    )
  }
  return (
    <DefaultCell
      collectionSlug={collectionSlug}
      cellData={status}
      field={{ type: 'text', name: 'runStatus' }}
      link
      linkURL={linkURL}
      rowData={rowData}
    />
  )
}

export function JobSummary({ data }: UIFieldServerProps) {
  const { error } = data
  const reason = typeof error === 'string' ? error : error?.message
  return (
    <div className="job-summary">
      <Status status={jobStatus(data)} />
      {data.hasError && typeof reason === 'string' && reason}
    </div>
  )
}

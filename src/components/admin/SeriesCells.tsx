'use client'

import { DefaultCell, Pill } from '@payloadcms/ui'
import type { CheckboxFieldClient, DefaultCellComponentProps, SelectFieldClient } from 'payload'
import type { RecurringEvent } from '@/src/payload-types'
import { recurringPatternLabel } from './recurring-series-cells'

type DayCellProps = DefaultCellComponentProps<SelectFieldClient, RecurringEvent['day']>
type ActiveCellProps = DefaultCellComponentProps<CheckboxFieldClient>

/** Retain Payload's row links and relationship-drawer selection when columns move. */
function textCell(props: DayCellProps | ActiveCellProps, text: string) {
  return <DefaultCell {...props} cellData={text} field={{ name: props.field.name, type: 'text' }} />
}

export function RepeatsCell(props: DayCellProps) {
  const { cellData, rowData } = props
  if (!rowData.occurrences) return <DefaultCell {...props} />
  return textCell(props, recurringPatternLabel(cellData, rowData.occurrences))
}

export function ActiveCell(props: ActiveCellProps) {
  const label = props.cellData ? 'Active' : 'Paused'
  if (props.link || props.onClick) return textCell(props, label)
  return (
    <Pill size="small" pillStyle={props.cellData ? 'success' : 'light'}>
      {label}
    </Pill>
  )
}

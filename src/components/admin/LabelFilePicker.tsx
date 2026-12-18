'use client'

import { Button, Dropzone, FieldLabel } from '@payloadcms/ui'
import { useId, useRef } from 'react'

/** Source files stay local: use Payload's picker controls without creating a Media document. */
export function LabelFilePicker({
  label,
  accept,
  buttonText,
  onSelect,
}: {
  label: string
  accept: string
  buttonText: string
  onSelect: (file: File) => void
}) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="field-type" style={{ flex: 1, minWidth: '240px' }}>
      <FieldLabel as="label" htmlFor={inputId} label={label} />
      <Dropzone onChange={(files) => onSelect(files[0])}>
        <div className="upload-dropzone-content">
          <Button buttonStyle="secondary" size="medium" onClick={() => inputRef.current?.click()}>
            {buttonText}
          </Button>
          <input
            id={inputId}
            ref={inputRef}
            type="file"
            accept={accept}
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              // Re-selecting the same file should retry a failed read or render.
              event.currentTarget.value = ''
              if (file) onSelect(file)
            }}
          />
          <p className="upload-dropzone-content__drag-text">or drag and drop</p>
        </div>
      </Dropzone>
    </div>
  )
}

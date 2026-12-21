import type { Field } from 'payload'

export const glasswareField = {
  name: 'glass',
  label: 'Glassware',
  type: 'select',
  required: true,
  options: [
    { label: 'Pint', value: 'pint' },
    { label: 'Stein', value: 'stein' },
    { label: 'Teku', value: 'teku' },
    { label: 'UHA', value: 'uha' },
  ],
} satisfies Field

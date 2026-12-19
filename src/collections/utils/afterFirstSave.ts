import type { Condition } from 'payload'

/** Hide derived metadata and joins until there is a saved document to inspect. */
export const afterFirstSave: Condition = (_data, _siblings, { operation }) => operation !== 'create'

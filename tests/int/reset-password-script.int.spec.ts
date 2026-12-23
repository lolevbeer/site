/**
 * `payload run` imports a script and calls process.exit as soon as that import
 * settles. So scripts/reset-password.ts must end with a top-level
 * `await resetPassword()`. Without the await, the import settles at the first
 * `await getPayload(...)`, and every mode that touches the database exits 0
 * having done nothing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

const { update } = vi.hoisted(() => ({ update: vi.fn(async () => ({ roles: ['bartender'] })) }))
vi.mock('@/src/payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => ({
    find: async () => ({ docs: [{ id: 'u1', email: 'staff@example.com', roles: [] }] }),
    update,
  }),
}))

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('scripts/reset-password.ts', () => {
  it('ends by awaiting resetPassword(), so payload run waits for it before exiting', () => {
    const source = fs.readFileSync(path.join(ROOT, 'scripts/reset-password.ts'), 'utf8')

    expect(source.trimEnd().split('\n').at(-1)).toBe('await resetPassword()')
  })
  it('changes only the password, so a user with no roles is not made an admin', async () => {
    const argv = process.argv
    process.argv = ['node', 'reset-password.ts', 'staff@example.com', 'new-password-123']
    vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await import('@/scripts/reset-password')
    } finally {
      process.argv = argv
      vi.restoreAllMocks()
    }

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'u1', data: { password: 'new-password-123' } }),
    )
  })
})

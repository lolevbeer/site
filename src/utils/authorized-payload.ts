/** Payload and the signed-in user for an admin server action, or an error when their role isn't allowed. */
import { headers } from 'next/headers'
import { getPayload, type Payload } from 'payload'
import config from '@payload-config'
import { hasRole, type Role } from '@/src/access/roles'
import type { User } from '@/src/payload-types'

export interface AuthorizedPayload {
  payload: Payload
  user: User
}

export async function getAuthorizedPayload(allowedRoles: Role[]): Promise<AuthorizedPayload> {
  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: await headers() })
  const cmsUser = user as User | null

  if (!cmsUser || !hasRole(cmsUser, allowedRoles)) {
    throw new Error('Unauthorized')
  }

  return { payload, user: cmsUser }
}

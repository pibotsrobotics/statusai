import type { FastifyRequest, FastifyReply } from 'fastify'
import { prisma } from '../lib/prisma'
import { UnauthorizedError, ForbiddenError } from '../lib/errors'

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

declare module 'fastify' {
  interface FastifyRequest {
    userId: string
    userRole: string        // 'admin' | 'client'
    userClientId: string | null  // set when role === 'client'
  }
}

async function validateSession(req: FastifyRequest) {
  const sessionToken = req.cookies['session']
  if (!sessionToken) throw new UnauthorizedError()

  const session = await prisma.session.findUnique({
    where: { token: sessionToken },
    include: {
      user: {
        include: { portalAccess: true },
      },
    },
  })

  if (!session || session.expiresAt < new Date()) throw new UnauthorizedError()

  if (MUTATING_METHODS.has(req.method.toUpperCase())) {
    const csrfHeader = req.headers['x-csrf-token'] as string | undefined
    const csrfCookie = req.cookies['csrf']
    if (!csrfHeader || !csrfCookie || csrfHeader !== csrfCookie) {
      throw new ForbiddenError('Invalid CSRF token')
    }
  }

  req.userId = session.userId
  req.userRole = session.user.role
  req.userClientId = session.user.portalAccess?.clientId ?? null
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  await validateSession(req)
}

/** Admin only — client users get 403 */
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  await validateSession(req)
  if (req.userRole !== 'admin') throw new ForbiddenError('Admin access required')
}

/** Client portal — admin users get 403 (use admin routes instead) */
export async function requireClientAuth(req: FastifyRequest, reply: FastifyReply) {
  await validateSession(req)
  if (req.userRole !== 'client') throw new ForbiddenError('Client access required')
  if (!req.userClientId) throw new ForbiddenError('No client profile linked')
}

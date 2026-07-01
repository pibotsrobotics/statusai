import type { FastifyInstance } from 'fastify'
import bcrypt from 'bcrypt'
import crypto from 'crypto'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireAuth } from '../middleware/auth'
import { UnauthorizedError, ValidationError } from '../lib/errors'
import { sessionCookieOptions, csrfCookieOptions } from '../lib/cookies'
import { LoginSchema, ChangePasswordSchema } from 'shared'

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export async function authRoutes(app: FastifyInstance) {
  // POST /api/v1/auth/login
  app.post('/login', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    handler: async (req, reply) => {
      const body = LoginSchema.parse(req.body)

      const user = await prisma.user.findUnique({ where: { email: body.email } })
      if (!user) throw new UnauthorizedError('Invalid credentials')

      const valid = await bcrypt.compare(body.password, user.passwordHash)
      if (!valid) throw new UnauthorizedError('Invalid credentials')

      const token = crypto.randomBytes(32).toString('hex')
      const csrfToken = crypto.randomBytes(32).toString('hex')

      await prisma.session.create({
        data: {
          userId: user.id,
          token,
          csrfToken,
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
      })

      // Cookie options come from a helper that picks lax+http for dev and
      // none+https for prod — see lib/cookies.ts for the reasoning.
      reply
        .setCookie('session', token, sessionCookieOptions())
        .setCookie('csrf', csrfToken, csrfCookieOptions())

      // Fetch clientId if this is a client user
      const portalAccess = user.role === 'client'
        ? await prisma.clientUser.findUnique({ where: { userId: user.id } })
        : null

      return reply.code(200).send({
        data: { id: user.id, email: user.email, name: user.name, role: user.role, clientId: portalAccess?.clientId ?? null },
      })
    },
  })

  // GET /api/v1/auth/me
  app.get('/me', { preHandler: requireAuth }, async (req, reply) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, include: { portalAccess: true } })
    return reply.send({ data: { id: user.id, email: user.email, name: user.name, role: user.role, clientId: user.portalAccess?.clientId ?? null } })
  })

  // POST /api/v1/auth/logout
  app.post('/logout', { preHandler: requireAuth }, async (req, reply) => {
    const token = req.cookies['session']
    if (token) await prisma.session.deleteMany({ where: { token } })

    reply
      .clearCookie('session', sessionCookieOptions())
      .clearCookie('csrf', csrfCookieOptions())

    return reply.send({ data: null })
  })

  // POST /api/v1/auth/change-password
  app.post('/change-password', { preHandler: requireAuth }, async (req, reply) => {
    const body = ChangePasswordSchema.parse(req.body)
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } })

    const valid = await bcrypt.compare(body.currentPassword, user.passwordHash)
    if (!valid) throw new ValidationError('Current password is incorrect')

    const newHash = await bcrypt.hash(body.newPassword, 12)
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ])

    reply.clearCookie('session', sessionCookieOptions()).clearCookie('csrf', csrfCookieOptions())
    return reply.send({ data: null })
  })
}

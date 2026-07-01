import type { FastifyInstance } from 'fastify'
import { requireAuth, requireAdmin } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { writeAudit } from '../lib/audit'
import { NotFoundError, ConflictError } from '../lib/errors'
import { CreateClientSchema, UpdateClientSchema, ListClientsQuerySchema } from 'shared'
import bcrypt from 'bcrypt'

export async function clientRoutes(app: FastifyInstance) {
  // GET /api/v1/clients
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const q = ListClientsQuerySchema.parse(req.query)
    const where: Record<string, unknown> = { deletedAt: null }
    if (!q.includeArchived) where.archivedAt = null
    if (q.search) {
      where.OR = [
        { name: { contains: q.search.trim(), mode: 'insensitive' } },
        { company: { contains: q.search.trim(), mode: 'insensitive' } },
      ]
    }
    if (q.cursor) where.id = { gt: q.cursor }

    const sortMap: Record<string, string> = { created_at: 'createdAt', name: 'name', company: 'company' }
    const sortField = sortMap[q.sort] ?? 'name'
    const items = await prisma.client.findMany({
      where,
      orderBy: [{ [sortField]: q.order }, { id: 'asc' }],
      take: q.limit + 1,
      include: {
        // NB: relation on Client is `portalUser` (singular, one-to-one), not
        // `portalUsers`. The old name was a latent bug — the route worked only
        // when no client had been seeded yet, so Prisma never validated the
        // include shape against real data.
        _count: { select: { projectClients: true, requests: true } },
        portalUser: { select: { id: true } },
      },
    })
    const hasMore = items.length > q.limit
    const data = hasMore ? items.slice(0, q.limit) : items
    const nextCursor = hasMore ? data[data.length - 1].id : null
    return reply.send({ data, nextCursor })
  })

  // POST /api/v1/clients
  app.post('/', { preHandler: requireAuth }, async (req, reply) => {
    const body = CreateClientSchema.parse(req.body)
    const client = await prisma.client.create({ data: body })
    await writeAudit({ entityType: 'Client', entityId: client.id, entityName: client.name, action: 'create', actorUserId: req.userId, after: client })
    return reply.code(201).send({ data: client })
  })

  // GET /api/v1/clients/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        projectClients: {
          include: { mainProject: true, subProject: true },
        },
      },
    })
    if (!client) throw new NotFoundError()
    return reply.send({ data: client })
  })

  // PATCH /api/v1/clients/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = UpdateClientSchema.parse(req.body)
    const existing = await prisma.client.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    if (existing.updatedAt.toISOString() !== new Date(body.updatedAt).toISOString()) {
      throw new ConflictError('Stale update')
    }
    const { updatedAt: _, ...data } = body
    const client = await prisma.client.update({ where: { id }, data })
    await writeAudit({ entityType: 'Client', entityId: id, entityName: client.name, action: 'update', actorUserId: req.userId, before: existing, after: client })
    return reply.send({ data: client })
  })

  // POST /api/v1/clients/:id/archive
  app.post('/:id/archive', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id } })
    if (!client) throw new NotFoundError()
    if (client.archivedAt) throw new ConflictError('Already archived')

    // Check if owner of any active sub-project
    const ownerLink = await prisma.projectClient.findFirst({
      where: { clientId: id, role: 'owner', subProject: { archivedAt: null } },
    })
    if (ownerLink) throw new ConflictError('Client is owner of an active sub-project — reassign before archiving')

    const updated = await prisma.client.update({ where: { id }, data: { archivedAt: new Date() } })
    await writeAudit({ entityType: 'Client', entityId: id, entityName: client.name, action: 'archive', actorUserId: req.userId })
    return reply.send({ data: updated })
  })

  // POST /api/v1/clients/:id/restore
  app.post('/:id/restore', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id } })
    if (!client) throw new NotFoundError()
    if (!client.archivedAt) throw new ConflictError('Not archived')
    const updated = await prisma.client.update({ where: { id }, data: { archivedAt: null } })
    return reply.send({ data: updated })
  })

  // POST /api/v1/clients/:id/delete — soft-delete (unlinks from projects, does NOT cascade delete)
  app.post('/:id/delete', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id }, include: { projectClients: true } })
    if (!client) throw new NotFoundError()
    await prisma.$transaction(async (tx) => {
      // Unlink from all projects
      await tx.projectClient.deleteMany({ where: { clientId: id } })
      await tx.client.update({ where: { id }, data: { deletedAt: new Date() } })
    })
    await writeAudit({ entityType: 'Client', entityId: id, entityName: client.name, action: 'delete', actorUserId: req.userId })
    return reply.send({ data: { id, unlinkedCount: client.projectClients.length } })
  })

  // POST /api/v1/clients/:id/restore-deleted
  app.post('/:id/restore-deleted', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id } })
    if (!client) throw new NotFoundError()
    await prisma.client.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/clients/:id/delete-forever
  app.post('/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id } })
    if (!client) throw new NotFoundError()
    await writeAudit({ entityType: 'Client', entityId: id, entityName: client.name, action: 'hard-delete', actorUserId: req.userId })
    await prisma.client.delete({ where: { id } })
    return reply.status(204).send()
  })

  // ── Portal Access (credential management) ─────────────────────────────────

  // GET /api/v1/clients/:id/portal-access — check if client has a login
  app.get('/:id/portal-access', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const client = await prisma.client.findUnique({ where: { id }, include: { portalUser: { include: { user: true } } } })
    if (!client) throw new NotFoundError()
    if (!client.portalUser) return reply.send({ data: null })
    return reply.send({ data: { email: client.portalUser.user.email, createdAt: client.portalUser.createdAt } })
  })

  // POST /api/v1/clients/:id/portal-access — create portal login
  app.post('/:id/portal-access', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = req.body as { email: string; password: string }
    if (!body.email || !body.password || body.password.length < 8) {
      return reply.code(400).send({ error: 'Email and password (min 8 chars) required' })
    }
    const client = await prisma.client.findUnique({ where: { id }, include: { portalUser: true } })
    if (!client) throw new NotFoundError()
    if (client.portalUser) throw new ConflictError('Portal access already exists for this client')

    const existing = await prisma.user.findUnique({ where: { email: body.email } })
    if (existing) throw new ConflictError('Email already in use')

    const passwordHash = await bcrypt.hash(body.password, 10)
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: body.email, passwordHash, name: client.name, role: 'client' },
      })
      const link = await tx.clientUser.create({ data: { userId: user.id, clientId: id } })
      return { user, link }
    })
    await writeAudit({ entityType: 'Client', entityId: id, entityName: client.name, action: 'portal-access-create', actorUserId: req.userId })
    return reply.code(201).send({ data: { email: result.user.email, createdAt: result.link.createdAt } })
  })

  // PATCH /api/v1/clients/:id/portal-access — reset password
  app.patch('/:id/portal-access', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = req.body as { password: string }
    if (!body.password || body.password.length < 8) {
      return reply.code(400).send({ error: 'Password must be at least 8 characters' })
    }
    const link = await prisma.clientUser.findUnique({ where: { clientId: id }, include: { user: true } })
    if (!link) throw new NotFoundError('No portal access found')
    const passwordHash = await bcrypt.hash(body.password, 10)
    await prisma.user.update({ where: { id: link.userId }, data: { passwordHash } })
    return reply.send({ data: { ok: true } })
  })

  // DELETE /api/v1/clients/:id/portal-access — revoke login
  app.delete('/:id/portal-access', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const link = await prisma.clientUser.findUnique({ where: { clientId: id } })
    if (!link) throw new NotFoundError('No portal access found')
    await prisma.user.delete({ where: { id: link.userId } }) // cascades ClientUser + Sessions
    await writeAudit({ entityType: 'Client', entityId: id, entityName: '', action: 'portal-access-revoke', actorUserId: req.userId })
    return reply.status(204).send()
  })
}

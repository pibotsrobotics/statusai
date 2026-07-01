import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { writeAudit } from '../lib/audit'
import { NotFoundError, ConflictError } from '../lib/errors'
import {
  UpdateSubProjectSchema,
  LinkClientSchema,
  UpdateClientRoleSchema,
  PromoteOwnerSchema,
} from 'shared'

export async function subProjectRoutes(app: FastifyInstance) {
  // GET /api/v1/sub-projects/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({
      where: { id },
      include: {
        mainProject: true,
        tasks: {
          orderBy: { orderIndex: 'asc' }, take: 200,
          include: { updates: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, body: true, createdAt: true } } },
        },
        reports: { orderBy: { createdAt: 'desc' }, take: 100 },
        projectClients: { include: { client: true } },
      },
    })
    if (!sp) throw new NotFoundError()
    const { projectClients, ...rest } = sp
    return reply.send({ data: { ...rest, clients: projectClients } })
  })

  // PATCH /api/v1/sub-projects/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = UpdateSubProjectSchema.parse(req.body)
    const existing = await prisma.subProject.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    if (existing.updatedAt.toISOString() !== new Date(body.updatedAt).toISOString()) {
      throw new ConflictError('Stale update')
    }
    const { updatedAt: _, ...data } = body
    const sp = await prisma.subProject.update({
      where: { id },
      data: {
        ...data,
        startDate: data.startDate === null ? null : data.startDate ? new Date(data.startDate) : undefined,
        targetDate: data.targetDate === null ? null : data.targetDate ? new Date(data.targetDate) : undefined,
      },
    })
    await writeAudit({ entityType: 'SubProject', entityId: id, entityName: sp.name, action: 'update', actorUserId: req.userId, before: existing, after: sp })
    return reply.send({ data: sp })
  })

  // POST /api/v1/sub-projects/:id/archive
  app.post('/:id/archive', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    if (sp.archivedAt) throw new ConflictError('Already archived')
    const updated = await prisma.subProject.update({ where: { id }, data: { archivedAt: new Date() } })
    await writeAudit({ entityType: 'SubProject', entityId: id, entityName: sp.name, action: 'archive', actorUserId: req.userId })
    return reply.send({ data: updated })
  })

  // POST /api/v1/sub-projects/:id/restore
  app.post('/:id/restore', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    if (!sp.archivedAt) throw new ConflictError('Not archived')
    const updated = await prisma.subProject.update({ where: { id }, data: { archivedAt: null } })
    return reply.send({ data: updated })
  })

  // POST /api/v1/sub-projects/:id/reorder
  app.post('/:id/reorder', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const { orderIndex } = req.body as { orderIndex: number }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const updated = await prisma.subProject.update({ where: { id }, data: { orderIndex } })
    return reply.send({ data: updated })
  })

  // GET /api/v1/sub-projects/:id/clients
  app.get('/:id/clients', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const links = await prisma.projectClient.findMany({
      where: { subProjectId: id },
      include: { client: true },
    })
    return reply.send({ data: links })
  })

  // POST /api/v1/sub-projects/:id/clients
  app.post('/:id/clients', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = LinkClientSchema.parse(req.body)
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    if (sp.archivedAt) throw new ConflictError('Sub-project is archived')
    const existing = await prisma.projectClient.findUnique({ where: { clientId_subProjectId: { clientId: body.clientId, subProjectId: id } } })
    if (existing) throw new ConflictError('Client already linked')
    const link = await prisma.projectClient.create({ data: { clientId: body.clientId, subProjectId: id, role: body.role } })
    return reply.code(201).send({ data: link })
  })

  // PATCH /api/v1/sub-projects/:id/clients/:clientId
  app.patch('/:id/clients/:clientId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, clientId } = req.params as { id: string; clientId: string }
    const body = UpdateClientRoleSchema.parse(req.body)
    const link = await prisma.projectClient.findUnique({ where: { clientId_subProjectId: { clientId, subProjectId: id } } })
    if (!link) throw new NotFoundError('Client not linked')
    if (link.role === 'owner' && body.role !== 'owner') throw new ConflictError('Cannot demote owner — use promote-owner endpoint')
    const updated = await prisma.projectClient.update({ where: { id: link.id }, data: { role: body.role } })
    return reply.send({ data: updated })
  })

  // DELETE /api/v1/sub-projects/:id/clients/:clientId
  app.delete('/:id/clients/:clientId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, clientId } = req.params as { id: string; clientId: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const link = await prisma.projectClient.findUnique({ where: { clientId_subProjectId: { clientId, subProjectId: id } } })
    if (!link) throw new NotFoundError('Client not linked')
    if (link.role === 'owner') throw new ConflictError('Cannot remove owner — use promote-owner first')
    await prisma.projectClient.delete({ where: { id: link.id } })
    return reply.send({ data: null })
  })

  // POST /api/v1/sub-projects/:id/promote-owner
  app.post('/:id/promote-owner', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = PromoteOwnerSchema.parse(req.body)
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    if (sp.archivedAt) throw new ConflictError('Sub-project is archived')
    const newOwnerLink = await prisma.projectClient.findUnique({ where: { clientId_subProjectId: { clientId: body.newOwnerId, subProjectId: id } } })
    if (!newOwnerLink) throw new NotFoundError('New owner not linked to this sub-project')
    if (newOwnerLink.role === 'owner') throw new ConflictError('Client is already the owner')

    const oldOwnerLink = await prisma.projectClient.findFirst({ where: { subProjectId: id, role: 'owner' } })
    const result = await prisma.$transaction(async (tx) => {
      if (oldOwnerLink) {
        await tx.projectClient.update({ where: { id: oldOwnerLink.id }, data: { role: 'stakeholder' } })
      }
      const updated = await tx.projectClient.update({ where: { id: newOwnerLink.id }, data: { role: 'owner' } })
      return updated
    })
    await writeAudit({
      entityType: 'SubProject', entityId: id, entityName: sp.name, action: 'promote_owner',
      actorUserId: req.userId,
      before: { ownerId: oldOwnerLink?.clientId },
      after: { ownerId: body.newOwnerId },
    })
    const links = await prisma.projectClient.findMany({ where: { subProjectId: id } })
    return reply.send({ data: links })
  })

  // GET /api/v1/sub-projects/:id/tasks
  app.get('/:id/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const tasks = await prisma.task.findMany({ where: { subProjectId: id }, orderBy: { orderIndex: 'asc' } })
    return reply.send({ data: tasks })
  })

  // POST /api/v1/sub-projects/:id/tasks
  app.post('/:id/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const body = req.body as Record<string, unknown>
    const task = await prisma.task.create({
      data: {
        subProjectId: id,
        title: String(body.title),
        description: (body.description as string) ?? undefined,
        priority: (body.priority as string) ?? 'medium',
        dueDate: body.dueDate ? new Date(body.dueDate as string) : undefined,
      },
    })
    return reply.code(201).send({ data: task })
  })

  // GET /api/v1/sub-projects/:id/reports
  app.get('/:id/reports', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const reports = await prisma.report.findMany({ where: { subProjectId: id }, orderBy: { createdAt: 'desc' } })
    return reply.send({ data: reports })
  })

  // POST /api/v1/sub-projects/:id/delete
  app.post('/:id/delete', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    const now = new Date()
    await prisma.$transaction(async (tx) => {
      await tx.task.updateMany({ where: { subProjectId: id }, data: { deletedAt: now } })
      await tx.meeting.updateMany({ where: { subProjectId: id }, data: { deletedAt: now } })
      await tx.subProject.update({ where: { id }, data: { deletedAt: now } })
    })
    await writeAudit({ entityType: 'SubProject', entityId: id, entityName: sp.name, action: 'delete', actorUserId: req.userId })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/sub-projects/:id/restore-deleted
  app.post('/:id/restore-deleted', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    await prisma.$transaction(async (tx) => {
      await tx.subProject.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
      await tx.task.updateMany({ where: { subProjectId: id, deletedAt: sp.deletedAt }, data: { deletedAt: null } })
      await tx.meeting.updateMany({ where: { subProjectId: id, deletedAt: sp.deletedAt }, data: { deletedAt: null } })
    })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/sub-projects/:id/delete-forever
  app.post('/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const sp = await prisma.subProject.findUnique({ where: { id } })
    if (!sp) throw new NotFoundError()
    await writeAudit({ entityType: 'SubProject', entityId: id, entityName: sp.name, action: 'hard-delete', actorUserId: req.userId })
    await prisma.subProject.delete({ where: { id } })
    return reply.status(204).send()
  })
}

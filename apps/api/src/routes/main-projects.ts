import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { writeAudit } from '../lib/audit'
import { NotFoundError, ConflictError } from '../lib/errors'
import {
  CreateMainProjectSchema,
  UpdateMainProjectSchema,
  ListMainProjectsQuerySchema,
  LinkClientSchema,
  UpdateClientRoleSchema,
  PromoteOwnerSchema,
} from 'shared'

export async function mainProjectRoutes(app: FastifyInstance) {
  // GET /api/v1/main-projects
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const q = ListMainProjectsQuerySchema.parse(req.query)
    const where: Record<string, unknown> = { deletedAt: null }
    if (q.archived) {
      where.archivedAt = { not: null }
    } else if (!q.includeArchived) {
      where.archivedAt = null
    }
    if (q.status) where.status = q.status
    if (q.cursor) where.id = { gt: q.cursor }

    const sortMap: Record<string, string> = { created_at: 'createdAt', updated_at: 'updatedAt', name: 'name' }
    const sortField = sortMap[q.sort] ?? 'createdAt'
    const rawItems = await prisma.mainProject.findMany({
      where,
      orderBy: [{ [sortField]: q.order }, { id: 'asc' }],
      take: q.limit + 1,
      include: {
        _count: {
          select: {
            subProjects: { where: { archivedAt: null, deletedAt: null } },
          },
        },
        tasks: {
          where: { deletedAt: null },
          select: { status: true },
        },
        subProjects: {
          where: { deletedAt: null, archivedAt: null },
          select: {
            tasks: {
              where: { deletedAt: null },
              select: { status: true },
            },
          },
        },
      },
    })
    const hasMore = rawItems.length > q.limit
    const pageItems = hasMore ? rawItems.slice(0, q.limit) : rawItems
    const nextCursor = hasMore ? pageItems[pageItems.length - 1].id : null
    const data = pageItems.map(p => {
      const allTasks = [
        ...p.tasks,
        ...p.subProjects.flatMap(sp => sp.tasks),
      ]
      const taskStats = {
        total: allTasks.length,
        done: allTasks.filter(t => t.status === 'done').length,
        inProgress: allTasks.filter(t => t.status === 'in_progress').length,
        open: allTasks.filter(t => t.status === 'open').length,
      }
      const { tasks: _t, subProjects: _sp, _count, ...rest } = p
      return {
        ...rest,
        subProjectCount: _count.subProjects,
        taskStats,
      }
    })
    return reply.send({ data, nextCursor })
  })

  // POST /api/v1/main-projects
  app.post('/', { preHandler: requireAuth }, async (req, reply) => {
    const body = CreateMainProjectSchema.parse(req.body)
    const { startDate: createStartDate, dueDate: createDueDate, ...createRest } = body
    const mp = await prisma.mainProject.create({
      data: {
        ...createRest,
        startDate: createStartDate ? new Date(createStartDate) : undefined,
        dueDate: createDueDate ? new Date(createDueDate) : undefined,
      },
    })
    await writeAudit({ entityType: 'MainProject', entityId: mp.id, entityName: mp.name, action: 'create', actorUserId: req.userId, after: mp })
    return reply.code(201).send({ data: mp })
  })

  // GET /api/v1/main-projects/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({
      where: { id },
      include: {
        subProjects: { where: { archivedAt: null, deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        tasks: { where: { subProjectId: null, deletedAt: null }, orderBy: { orderIndex: 'asc' }, take: 200 },
        reports: { where: { subProjectId: null }, orderBy: { createdAt: 'desc' }, take: 100 },
        projectClients: { include: { client: true } },
        meetings: { where: { deletedAt: null, archivedAt: null }, orderBy: { meetingDate: 'desc' }, take: 50 },
      },
    })
    if (!mp) throw new NotFoundError()
    // Normalize projectClients → clients for frontend compatibility
    const { projectClients, ...rest } = mp
    return reply.send({ data: { ...rest, clients: projectClients } })
  })

  // PATCH /api/v1/main-projects/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = UpdateMainProjectSchema.parse(req.body)
    const existing = await prisma.mainProject.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    if (existing.updatedAt.toISOString() !== new Date(body.updatedAt).toISOString()) {
      throw new ConflictError('Stale update — record has been modified')
    }
    const { updatedAt: _, startDate: patchStartDate, dueDate: patchDueDate, ...patchRest } = body
    const data = {
      ...patchRest,
      startDate: patchStartDate === null ? null : patchStartDate ? new Date(patchStartDate) : undefined,
      dueDate: patchDueDate === null ? null : patchDueDate ? new Date(patchDueDate) : undefined,
    }
    const mp = await prisma.mainProject.update({ where: { id }, data })
    await writeAudit({ entityType: 'MainProject', entityId: mp.id, entityName: mp.name, action: 'update', actorUserId: req.userId, before: existing, after: mp })
    return reply.send({ data: mp })
  })

  // POST /api/v1/main-projects/:id/archive
  app.post('/:id/archive', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    if (mp.archivedAt) throw new ConflictError('Already archived')
    const updated = await prisma.mainProject.update({ where: { id }, data: { archivedAt: new Date() } })
    await writeAudit({ entityType: 'MainProject', entityId: id, entityName: mp.name, action: 'archive', actorUserId: req.userId })
    return reply.send({ data: updated })
  })

  // POST /api/v1/main-projects/:id/restore
  app.post('/:id/restore', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    if (!mp.archivedAt) throw new ConflictError('Not archived')
    const updated = await prisma.mainProject.update({ where: { id }, data: { archivedAt: null } })
    await writeAudit({ entityType: 'MainProject', entityId: id, entityName: mp.name, action: 'restore', actorUserId: req.userId })
    return reply.send({ data: updated })
  })

  // POST /api/v1/main-projects/:id/delete — soft-delete (sets deletedAt, cascades)
  app.post('/:id/delete', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({
      where: { id },
      include: {
        subProjects: { include: { tasks: true, meetings: true } },
        tasks: true,
        meetings: true,
      },
    })
    if (!mp) throw new NotFoundError()

    const now = new Date()
    await prisma.$transaction(async (tx) => {
      // Cascade delete sub-projects → tasks + meetings
      for (const sp of mp.subProjects) {
        await tx.task.updateMany({ where: { subProjectId: sp.id }, data: { deletedAt: now } })
        await tx.meeting.updateMany({ where: { subProjectId: sp.id }, data: { deletedAt: now } })
        await tx.subProject.update({ where: { id: sp.id }, data: { deletedAt: now } })
      }
      // Direct tasks + meetings on main project
      await tx.task.updateMany({ where: { mainProjectId: id }, data: { deletedAt: now } })
      await tx.meeting.updateMany({ where: { mainProjectId: id }, data: { deletedAt: now } })
      // Delete the project itself
      await tx.mainProject.update({ where: { id }, data: { deletedAt: now } })
    })
    await writeAudit({ entityType: 'MainProject', entityId: id, entityName: mp.name, action: 'delete', actorUserId: req.userId })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/main-projects/:id/restore-deleted
  app.post('/:id/restore-deleted', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()

    await prisma.$transaction(async (tx) => {
      await tx.mainProject.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
      // Restore sub-projects and their children that were deleted at the same time
      await tx.subProject.updateMany({ where: { mainProjectId: id, deletedAt: mp.deletedAt }, data: { deletedAt: null, archivedAt: null } })
      await tx.task.updateMany({ where: { mainProjectId: id, deletedAt: mp.deletedAt }, data: { deletedAt: null } })
      await tx.meeting.updateMany({ where: { mainProjectId: id, deletedAt: mp.deletedAt }, data: { deletedAt: null } })
    })
    await writeAudit({ entityType: 'MainProject', entityId: id, entityName: mp.name, action: 'restore-deleted', actorUserId: req.userId })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/main-projects/:id/delete-forever
  app.post('/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    await writeAudit({ entityType: 'MainProject', entityId: id, entityName: mp.name, action: 'hard-delete', actorUserId: req.userId })
    await prisma.mainProject.delete({ where: { id } })
    return reply.status(204).send()
  })

  // GET /api/v1/main-projects/:id/sub-projects
  app.get('/:id/sub-projects', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const { includeArchived } = req.query as { includeArchived?: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const where: Record<string, unknown> = { mainProjectId: id }
    if (!includeArchived || includeArchived !== 'true') where.archivedAt = null
    const sps = await prisma.subProject.findMany({ where, orderBy: { orderIndex: 'asc' } })
    return reply.send({ data: sps })
  })

  // POST /api/v1/main-projects/:id/sub-projects
  app.post('/:id/sub-projects', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const body = req.body as Record<string, unknown>
    const sp = await prisma.subProject.create({
      data: {
        mainProjectId: id,
        name: String(body.name),
        status: (body.status as string) ?? 'active',
        startDate: body.startDate ? new Date(body.startDate as string) : undefined,
        targetDate: body.targetDate ? new Date(body.targetDate as string) : undefined,
      },
    })
    await writeAudit({ entityType: 'SubProject', entityId: sp.id, entityName: sp.name, action: 'create', actorUserId: req.userId, after: sp })
    return reply.code(201).send({ data: sp })
  })

  // GET /api/v1/main-projects/:id/clients
  app.get('/:id/clients', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const links = await prisma.projectClient.findMany({
      where: { mainProjectId: id },
      include: { client: true },
    })
    return reply.send({ data: links })
  })

  // POST /api/v1/main-projects/:id/clients
  app.post('/:id/clients', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = LinkClientSchema.parse(req.body)
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const existing = await prisma.projectClient.findUnique({ where: { clientId_mainProjectId: { clientId: body.clientId, mainProjectId: id } } })
    if (existing) throw new ConflictError('Client already linked')
    const link = await prisma.projectClient.create({ data: { clientId: body.clientId, mainProjectId: id, role: body.role } })
    return reply.code(201).send({ data: link })
  })

  // PATCH /api/v1/main-projects/:id/clients/:clientId
  app.patch('/:id/clients/:clientId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, clientId } = req.params as { id: string; clientId: string }
    const body = UpdateClientRoleSchema.parse(req.body)
    const link = await prisma.projectClient.findUnique({ where: { clientId_mainProjectId: { clientId, mainProjectId: id } } })
    if (!link) throw new NotFoundError('Client not linked')
    const updated = await prisma.projectClient.update({ where: { id: link.id }, data: { role: body.role } })
    return reply.send({ data: updated })
  })

  // DELETE /api/v1/main-projects/:id/clients/:clientId
  app.delete('/:id/clients/:clientId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, clientId } = req.params as { id: string; clientId: string }
    const link = await prisma.projectClient.findUnique({ where: { clientId_mainProjectId: { clientId, mainProjectId: id } } })
    if (!link) throw new NotFoundError('Client not linked')
    await prisma.projectClient.delete({ where: { id: link.id } })
    return reply.send({ data: null })
  })

  // GET /api/v1/main-projects/:id/tasks — all tasks (direct + via sub-projects)
  app.get('/:id/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const tasks = await prisma.task.findMany({
      where: {
        deletedAt: null,
        OR: [
          { mainProjectId: id },
          { subProject: { mainProjectId: id } },
        ],
      },
      include: {
        subProject: { select: { id: true, name: true } },
        updates: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, body: true, createdAt: true } },
      },
      orderBy: [{ subProjectId: 'asc' }, { orderIndex: 'asc' }],
    })
    return reply.send({ data: tasks })
  })

  // POST /api/v1/main-projects/:id/tasks
  app.post('/:id/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const body = req.body as Record<string, unknown>
    const task = await prisma.task.create({
      data: {
        mainProjectId: id,
        title: String(body.title),
        description: (body.description as string) ?? undefined,
        priority: (body.priority as string) ?? 'medium',
        dueDate: body.dueDate ? new Date(body.dueDate as string) : undefined,
      },
    })
    return reply.code(201).send({ data: task })
  })

  // GET /api/v1/main-projects/:id/reports
  app.get('/:id/reports', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const reports = await prisma.report.findMany({ where: { mainProjectId: id }, orderBy: { createdAt: 'desc' } })
    return reply.send({ data: reports })
  })

  // POST /api/v1/main-projects/:id/reports
  app.post('/:id/reports', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const mp = await prisma.mainProject.findUnique({ where: { id } })
    if (!mp) throw new NotFoundError()
    const body = req.body as Record<string, unknown>
    const report = await prisma.report.create({
      data: {
        mainProjectId: id,
        title: String(body.title),
        body: String(body.body),
        periodStart: body.periodStart ? new Date(body.periodStart as string) : undefined,
        periodEnd: body.periodEnd ? new Date(body.periodEnd as string) : undefined,
      },
    })
    return reply.code(201).send({ data: report })
  })
}

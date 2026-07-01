import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { writeAudit } from '../lib/audit'
import { NotFoundError } from '../lib/errors'

export async function recentlyDeletedRoutes(app: FastifyInstance) {
  // GET /api/v1/recently-deleted — all soft-deleted items across all types
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const [mainProjects, subProjects, tasks, clients, meetings] = await Promise.all([
      prisma.mainProject.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        select: { id: true, name: true, deletedAt: true, colorTag: true },
      }),
      prisma.subProject.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        include: { mainProject: { select: { name: true, colorTag: true } } },
      }),
      prisma.task.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        include: {
          mainProject: { select: { name: true, colorTag: true } },
          subProject: { select: { name: true, mainProject: { select: { name: true, colorTag: true } } } },
        },
      }),
      prisma.client.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        select: { id: true, name: true, company: true, deletedAt: true },
      }),
      prisma.meeting.findMany({
        where: { deletedAt: { not: null } },
        orderBy: { deletedAt: 'desc' },
        include: {
          mainProject: { select: { name: true, colorTag: true } },
          subProject: { select: { name: true, mainProject: { select: { name: true, colorTag: true } } } },
        },
      }),
    ])

    const now = new Date()
    const DAYS_30 = 30 * 24 * 60 * 60 * 1000

    const items = [
      ...mainProjects.map(p => ({
        id: p.id, type: 'main_project' as const, name: p.name,
        colorTag: p.colorTag, projectName: null,
        deletedAt: p.deletedAt!.toISOString(),
        daysRemaining: Math.max(0, 30 - Math.floor((now.getTime() - p.deletedAt!.getTime()) / 86400000)),
      })),
      ...subProjects.map(sp => ({
        id: sp.id, type: 'sub_project' as const, name: sp.name,
        colorTag: sp.mainProject.colorTag, projectName: sp.mainProject.name,
        deletedAt: sp.deletedAt!.toISOString(),
        daysRemaining: Math.max(0, 30 - Math.floor((now.getTime() - sp.deletedAt!.getTime()) / 86400000)),
      })),
      ...tasks.map(t => {
        const proj = t.mainProject ?? t.subProject?.mainProject
        return {
          id: t.id, type: 'task' as const, name: t.title,
          colorTag: proj?.colorTag ?? 'zinc', projectName: proj?.name ?? null,
          deletedAt: t.deletedAt!.toISOString(),
          daysRemaining: Math.max(0, 30 - Math.floor((now.getTime() - t.deletedAt!.getTime()) / 86400000)),
        }
      }),
      ...clients.map(c => ({
        id: c.id, type: 'client' as const, name: c.name,
        colorTag: 'zinc', projectName: c.company,
        deletedAt: c.deletedAt!.toISOString(),
        daysRemaining: Math.max(0, 30 - Math.floor((now.getTime() - c.deletedAt!.getTime()) / 86400000)),
      })),
      ...meetings.map(m => {
        const proj = m.mainProject ?? m.subProject?.mainProject
        return {
          id: m.id, type: 'meeting' as const, name: m.title,
          colorTag: proj?.colorTag ?? 'zinc', projectName: proj?.name ?? null,
          deletedAt: m.deletedAt!.toISOString(),
          daysRemaining: Math.max(0, 30 - Math.floor((now.getTime() - m.deletedAt!.getTime()) / 86400000)),
        }
      }),
    ].sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime())

    return reply.send({ data: items })
  })

  // POST /api/v1/recently-deleted/:type/:id/restore
  app.post('/:type/:id/restore', { preHandler: requireAuth }, async (req, reply) => {
    const { type, id } = req.params as { type: string; id: string }

    switch (type) {
      case 'main_project':
        await prisma.mainProject.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
        break
      case 'sub_project':
        await prisma.subProject.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
        break
      case 'task':
        await prisma.task.update({ where: { id }, data: { deletedAt: null } })
        break
      case 'client':
        await prisma.client.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
        break
      case 'meeting':
        await prisma.meeting.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
        break
      default:
        throw new NotFoundError('Unknown type')
    }

    return reply.send({ data: { id, type } })
  })

  // POST /api/v1/recently-deleted/:type/:id/delete-forever
  app.post('/:type/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { type, id } = req.params as { type: string; id: string }

    switch (type) {
      case 'main_project': {
        const item = await prisma.mainProject.findUnique({ where: { id } })
        if (item) await writeAudit({ entityType: 'MainProject', entityId: id, entityName: item.name, action: 'hard-delete', actorUserId: req.userId })
        await prisma.mainProject.delete({ where: { id } })
        break
      }
      case 'sub_project': {
        const item = await prisma.subProject.findUnique({ where: { id } })
        if (item) await writeAudit({ entityType: 'SubProject', entityId: id, entityName: item.name, action: 'hard-delete', actorUserId: req.userId })
        await prisma.subProject.delete({ where: { id } })
        break
      }
      case 'task': {
        const item = await prisma.task.findUnique({ where: { id } })
        if (item) await writeAudit({ entityType: 'task', entityId: id, entityName: item.title, action: 'hard-delete', actorUserId: req.userId })
        await prisma.task.delete({ where: { id } })
        break
      }
      case 'client': {
        const item = await prisma.client.findUnique({ where: { id } })
        if (item) await writeAudit({ entityType: 'Client', entityId: id, entityName: item.name, action: 'hard-delete', actorUserId: req.userId })
        await prisma.client.delete({ where: { id } })
        break
      }
      case 'meeting': {
        const item = await prisma.meeting.findUnique({ where: { id } })
        if (item) await writeAudit({ entityType: 'Meeting', entityId: id, entityName: item.title, action: 'hard-delete', actorUserId: req.userId })
        await prisma.meeting.delete({ where: { id } })
        break
      }
      default:
        throw new NotFoundError('Unknown type')
    }

    return reply.status(204).send()
  })
}

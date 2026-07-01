import type { FastifyInstance } from 'fastify'
import { requireAdmin } from '../middleware/auth'
import { prisma } from '../lib/prisma'

const PAGE_SIZE = 50

export async function logsRoutes(app: FastifyInstance) {
  // GET /api/v1/logs
  // Query params: page, entityType, action, search
  app.get('/', { preHandler: requireAdmin }, async (req, reply) => {
    const q = req.query as {
      page?: string
      entityType?: string
      action?: string
      search?: string
    }

    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1)
    const skip = (page - 1) * PAGE_SIZE

    const where: Record<string, unknown> = {}
    if (q.entityType && q.entityType !== 'all') where.entityType = q.entityType
    if (q.action && q.action !== 'all') where.action = q.action
    if (q.search) {
      where.OR = [
        { entityName: { contains: q.search, mode: 'insensitive' } },
        { entityType: { contains: q.search, mode: 'insensitive' } },
        { action: { contains: q.search, mode: 'insensitive' } },
      ]
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: PAGE_SIZE,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
    ])

    return reply.send({
      data: logs,
      meta: {
        total,
        page,
        pageSize: PAGE_SIZE,
        totalPages: Math.ceil(total / PAGE_SIZE),
      },
    })
  })

  // GET /api/v1/logs/filters — distinct entity types and actions for filter dropdowns
  app.get('/filters', { preHandler: requireAdmin }, async (req, reply) => {
    const [entityTypes, actions] = await Promise.all([
      prisma.auditLog.findMany({
        select: { entityType: true },
        distinct: ['entityType'],
        orderBy: { entityType: 'asc' },
      }),
      prisma.auditLog.findMany({
        select: { action: true },
        distinct: ['action'],
        orderBy: { action: 'asc' },
      }),
    ])

    return reply.send({
      data: {
        entityTypes: entityTypes.map(r => r.entityType),
        actions: actions.map(r => r.action),
      },
    })
  })
}

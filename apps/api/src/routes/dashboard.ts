import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'

export async function dashboardRoutes(app: FastifyInstance) {
  // GET /api/v1/dashboard
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const today = new Date()
    today.setHours(23, 59, 59, 999)
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const [
      activeMainProjects,
      inProgressTasks,
      followUpsDue,
      overdueTasks,
      mainProjects,
      recentActivity,
    ] = await Promise.all([
      prisma.mainProject.count({ where: { archivedAt: null, status: 'active' } }),
      prisma.task.count({ where: { status: 'in_progress' } }),
      prisma.taskUpdate.count({ where: { followUpDate: { lte: today } } }),
      prisma.task.count({
        where: {
          status: { in: ['open', 'in_progress'] },
          dueDate: { lt: todayStart },
        },
      }),
      prisma.mainProject.findMany({
        where: { archivedAt: null },
        orderBy: { orderIndex: 'asc' },
        take: 10,
        include: {
          _count: { select: { subProjects: true } },
          tasks: { select: { status: true } },
          projectClients: {
            take: 4,
            include: { client: { select: { id: true, name: true } } },
          },
        },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
    ])

    const projectsWithStats = mainProjects.map((mp) => ({
      id: mp.id,
      name: mp.name,
      colorTag: mp.colorTag,
      status: mp.status,
      subProjectCount: mp._count.subProjects,
      taskStats: {
        total: mp.tasks.length,
        open: mp.tasks.filter((t) => t.status === 'open').length,
        inProgress: mp.tasks.filter((t) => t.status === 'in_progress').length,
        done: mp.tasks.filter((t) => t.status === 'done').length,
      },
      clients: mp.projectClients.map((pc) => pc.client),
    }))

    return reply.send({
      data: {
        stats: {
          activeMainProjects,
          inProgressTasks,
          followUpsDue,
          overdueTasks,
        },
        mainProjects: projectsWithStats,
        recentActivity: recentActivity.map((log) => ({
          id: log.id,
          entityType: log.entityType,
          entityId: log.entityId,
          entityName: log.entityName,
          action: log.action,
          actor: log.actor,
          createdAt: log.createdAt,
        })),
      },
    })
  })
}

import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { MyFocusQuerySchema } from 'shared'

export async function focusRoutes(app: FastifyInstance) {
  // GET /api/v1/focus
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const q = MyFocusQuerySchema.parse(req.query)
    const today = q.date ? new Date(q.date) : new Date()
    today.setHours(23, 59, 59, 999)
    const todayStart = new Date(today)
    todayStart.setHours(0, 0, 0, 0)

    const [followUps, monitoringDue, inProgress, overdue] = await Promise.all([
      // Follow-ups due today or earlier
      prisma.taskUpdate.findMany({
        where: { followUpDate: { lte: today } },
        include: { task: true },
        orderBy: { followUpDate: 'asc' },
      }),
      // Monitoring checks due today or earlier
      prisma.task.findMany({
        where: { status: 'monitoring', monitoringNextCheck: { lte: today } },
        orderBy: { monitoringNextCheck: 'asc' },
      }),
      // In-progress tasks
      prisma.task.findMany({
        where: { status: 'in_progress' },
        orderBy: [{ priority: 'asc' }, { dueDate: 'asc' }],
        take: 25,
      }),
      // Overdue open/in-progress tasks
      prisma.task.findMany({
        where: {
          status: { in: ['open', 'in_progress'] },
          dueDate: { lt: todayStart },
        },
        orderBy: { dueDate: 'asc' },
      }),
    ])

    return reply.send({
      data: {
        followUps,
        monitoringDue,
        inProgress,
        overdue,
      },
    })
  })
}

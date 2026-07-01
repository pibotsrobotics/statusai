import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { NotFoundError } from '../lib/errors'
import { nextRefId } from '../lib/refId'
import { UpdateReportSchema, ReportDraftQuerySchema } from 'shared'

export async function reportRoutes(app: FastifyInstance) {
  // GET /api/v1/reports — list
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const { mainProjectId, subProjectId } = req.query as { mainProjectId?: string; subProjectId?: string }
    const reports = await prisma.report.findMany({
      where: {
        ...(mainProjectId ? { mainProjectId } : {}),
        ...(subProjectId ? { subProjectId } : {}),
      },
      include: { mainProject: true, subProject: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return reply.send({ data: reports })
  })

  // POST /api/v1/reports — create
  app.post('/', { preHandler: requireAuth }, async (req, reply) => {
    const { title, body, mainProjectId, subProjectId, periodStart, periodEnd } = req.body as {
      title: string; body: string; mainProjectId?: string; subProjectId?: string
      periodStart?: string; periodEnd?: string
    }
    const refId = await nextRefId('RPT')
    const report = await prisma.report.create({
      data: {
        refId,
        title,
        body,
        mainProjectId: mainProjectId || null,
        subProjectId: subProjectId || null,
        periodStart: periodStart ? new Date(periodStart) : null,
        periodEnd: periodEnd ? new Date(periodEnd) : null,
      },
    })
    return reply.status(201).send({ data: report })
  })

  // GET /api/v1/reports/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const report = await prisma.report.findUnique({ where: { id }, include: { mainProject: true, subProject: true } })
    if (!report) throw new NotFoundError()
    return reply.send({ data: report })
  })

  // PATCH /api/v1/reports/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = UpdateReportSchema.parse(req.body)
    const existing = await prisma.report.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    const report = await prisma.report.update({
      where: { id },
      data: {
        ...body,
        periodStart: body.periodStart === null ? null : body.periodStart ? new Date(body.periodStart) : undefined,
        periodEnd: body.periodEnd === null ? null : body.periodEnd ? new Date(body.periodEnd) : undefined,
      },
    })
    return reply.send({ data: report })
  })

  // DELETE /api/v1/reports/:id
  app.delete('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.report.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    await prisma.report.delete({ where: { id } })
    return reply.send({ data: null })
  })

  // GET /api/v1/reports/draft — returns pre-formatted markdown
  app.get('/draft', { preHandler: requireAuth }, async (req, reply) => {
    const q = ReportDraftQuerySchema.parse(req.query)

    // Fetch project info
    let projectName = 'Project'
    let subProjects: Array<{ id: string; name: string }> = []

    if (q.mainProjectId) {
      const mp = await prisma.mainProject.findUnique({
        where: { id: q.mainProjectId },
        include: { subProjects: { where: { archivedAt: null }, orderBy: { orderIndex: 'asc' } } },
      })
      if (mp) {
        projectName = mp.name
        subProjects = mp.subProjects
      }
    } else if (q.subProjectId) {
      const sp = await prisma.subProject.findUnique({
        where: { id: q.subProjectId },
        include: { mainProject: true },
      })
      if (sp) projectName = `${sp.mainProject?.name ?? ''} → ${sp.name}`
    }

    // Date filter for updates
    const dateFilter = (q.periodStart || q.periodEnd)
      ? {
          createdAt: {
            ...(q.periodStart ? { gte: new Date(q.periodStart) } : {}),
            ...(q.periodEnd ? { lte: new Date(q.periodEnd) } : {}),
          },
        }
      : {}

    // Fetch tasks with updates in the period
    const taskFilter = q.mainProjectId
      ? { mainProjectId: q.mainProjectId }
      : { subProjectId: q.subProjectId }

    const tasks = await prisma.task.findMany({
      where: taskFilter,
      include: {
        updates: {
          where: dateFilter,
          orderBy: { createdAt: 'asc' },
        },
        subProject: true,
      },
      orderBy: { orderIndex: 'asc' },
    })

    // Filter to tasks with at least one update in the period
    const activeTasks = tasks.filter(t => t.updates.length > 0)

    // Status sort priority
    const STATUS_ORDER: Record<string, number> = {
      in_progress: 0, monitoring: 1, open: 2, done: 3, linked_out: 4, closed: 5,
    }

    const sortTasks = (a: typeof activeTasks[0], b: typeof activeTasks[0]) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)

    const formatUpdateType = (body: string, followUpDate: Date | string | null) => {
      if (followUpDate) return 'Follow-up'
      if (body.startsWith('[Escalation]') || body.includes('🚨')) return 'Escalation'
      if (body.startsWith('[Monitoring check')) return 'Check'
      return 'Note'
    }

    const fmtDate = (d: Date | string) =>
      new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

    const periodLabel = q.periodStart || q.periodEnd
      ? `${q.periodStart ? fmtDate(q.periodStart) : 'Start'} — ${q.periodEnd ? fmtDate(q.periodEnd) : 'Today'}`
      : 'All time'

    // Build markdown
    const lines: string[] = [
      `# Project Report: ${projectName}`,
      `**Period:** ${periodLabel}`,
      '',
    ]

    // Group tasks by sub-project (if querying main project)
    const renderTasks = (taskList: typeof activeTasks) => {
      taskList.sort(sortTasks).forEach(task => {
        lines.push(`### ${task.title} — ${task.status.replace('_', ' ')}`)
        task.updates.forEach(u => {
          const type = formatUpdateType(u.body, u.followUpDate)
          const preview = u.body.replace(/^\[.*?\]\s*/, '').slice(0, 200)
          const ellipsis = u.body.length > 200 ? '…' : ''
          lines.push(`- **${fmtDate(u.createdAt)} · ${type}:** ${preview}${ellipsis}`)
        })
        lines.push('')
      })
    }

    if (q.mainProjectId && subProjects.length > 0) {
      // Direct tasks (no sub-project)
      const direct = activeTasks.filter(t => !t.subProjectId)
      if (direct.length) {
        lines.push('## Direct Tasks')
        renderTasks(direct)
      }
      // Per sub-project
      subProjects.forEach(sp => {
        const spTasks = activeTasks.filter(t => t.subProjectId === sp.id)
        if (spTasks.length) {
          lines.push(`## ${sp.name}`)
          renderTasks(spTasks)
        }
      })
    } else {
      renderTasks(activeTasks)
    }

    // Summary
    const stats = {
      active: activeTasks.filter(t => ['open', 'in_progress', 'monitoring'].includes(t.status)).length,
      completed: activeTasks.filter(t => ['done', 'closed', 'linked_out'].includes(t.status)).length,
      followUps: activeTasks.flatMap(t => t.updates).filter(u => u.followUpDate).length,
    }

    lines.push('---')
    lines.push(`**Summary:** ${stats.active} tasks active, ${stats.completed} completed, ${stats.followUps} follow-ups pending.`)

    const suggestedTitle = `${projectName} Report — ${fmtDate(new Date())}`

    return reply.send({
      data: {
        body: lines.join('\n'),
        suggestedTitle,
      },
    })
  })
}

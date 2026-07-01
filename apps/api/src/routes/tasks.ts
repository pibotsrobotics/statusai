import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { writeAudit } from '../lib/audit'
import { enqueueOutboundTaskSync } from '../lib/googleHooks'
import { nextRefId } from '../lib/refId'
import { NotFoundError, ConflictError, ValidationError } from '../lib/errors'
import { UpdateTaskSchema, TransitionTaskSchema, MonitoringCheckSchema, CreateTaskUpdateSchema, EditTaskUpdateSchema, CreateTaskLinkSchema, ReorderTaskSchema } from 'shared'
import { VALID_TRANSITIONS, TERMINAL_STATUSES } from 'shared'
import type { TaskStatus } from 'shared'

export async function taskRoutes(app: FastifyInstance) {
  // GET /api/v1/tasks — list with filters
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const q = req.query as {
      status?: string | string[]
      priority?: string | string[]
      mainProjectId?: string
      subProjectId?: string
      due?: string
      sort?: string
      order?: string
      cursor?: string
      limit?: string
    }
    const limit = Math.min(parseInt(q.limit ?? '25', 10), 100)
    const statuses = q.status ? (Array.isArray(q.status) ? q.status : [q.status]) : undefined
    const priorities = q.priority ? (Array.isArray(q.priority) ? q.priority : [q.priority]) : undefined

    const today = new Date()
    today.setHours(23, 59, 59, 999)
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const where: Record<string, unknown> = { deletedAt: null }
    if (statuses?.length) where.status = { in: statuses }
    if (priorities?.length) where.priority = { in: priorities }
    if (q.mainProjectId) where.mainProjectId = q.mainProjectId
    if (q.subProjectId) where.subProjectId = q.subProjectId
    if (q.due === 'overdue') where.dueDate = { lt: todayStart }
    else if (q.due === 'today') where.dueDate = { gte: todayStart, lte: today }
    else if (q.due === 'this_week') {
      const weekEnd = new Date(todayStart)
      weekEnd.setDate(weekEnd.getDate() + 7)
      where.dueDate = { gte: todayStart, lte: weekEnd }
    } else if (q.due === 'no_date') where.dueDate = null
    if (q.cursor) where.id = { gt: q.cursor }

    const sortMap: Record<string, string> = { created_at: 'createdAt', updated_at: 'updatedAt', due_date: 'dueDate', priority: 'priority', status: 'status' }
    const sortField = sortMap[q.sort ?? 'created_at'] ?? 'createdAt'
    const order = q.order ?? 'desc'

    const items = await prisma.task.findMany({
      where,
      orderBy: [{ [sortField]: order }, { id: 'asc' }],
      take: limit + 1,
      include: {
        mainProject: { select: { id: true, name: true, colorTag: true } },
        subProject: { select: { id: true, name: true, mainProject: { select: { id: true, name: true, colorTag: true } } } },
        updates: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    })
    const hasMore = items.length > limit
    const data = hasMore ? items.slice(0, limit) : items
    return reply.send({ data, nextCursor: hasMore ? data[data.length - 1].id : null })
  })

  // POST /api/v1/tasks — create
  app.post('/', { preHandler: requireAuth }, async (req, reply) => {
    const { title, description, priority, dueDate, mainProjectId, subProjectId } = req.body as {
      title: string; description?: string; priority?: string; dueDate?: string
      mainProjectId?: string; subProjectId?: string
    }
    if (!title?.trim()) throw new ValidationError('title is required')
    const refId = await nextRefId('TSK')
    const task = await prisma.task.create({
      data: {
        refId,
        title: title.trim(),
        description: description || null,
        priority: priority || 'medium',
        dueDate: dueDate ? new Date(dueDate) : null,
        mainProjectId: mainProjectId || null,
        subProjectId: subProjectId || null,
        status: 'open',
      },
    })
    const session = (req as any).session
    await writeAudit({ entityType: 'task', entityId: task.id, entityName: task.title, action: 'created', actorUserId: session?.userId })
    enqueueOutboundTaskSync(task.id, 'create', req.userId)
    return reply.status(201).send({ data: task })
  })

  // GET /api/v1/tasks/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        updates: { orderBy: { createdAt: 'asc' }, take: 500 },
        linksFrom: { include: { targetTask: { include: { mainProject: { select: { id: true, name: true, colorTag: true } } } } } },
        linksTo: { include: { sourceTask: { include: { mainProject: { select: { id: true, name: true, colorTag: true } } } } } },
      },
    })
    if (!task) throw new NotFoundError()
    return reply.send({ data: task })
  })

  // PATCH /api/v1/tasks/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = UpdateTaskSchema.parse(req.body)
    const existing = await prisma.task.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    if (existing.updatedAt.toISOString() !== new Date(body.updatedAt).toISOString()) {
      throw new ConflictError('Stale update')
    }
    const { updatedAt: _, ...data } = body
    const task = await prisma.task.update({
      where: { id },
      data: {
        ...data,
        dueDate: data.dueDate === null ? null : data.dueDate ? new Date(data.dueDate) : undefined,
      },
    })
    await writeAudit({ entityType: 'Task', entityId: id, entityName: task.title, action: 'update', actorUserId: req.userId, before: existing, after: task })
    enqueueOutboundTaskSync(id, 'update', req.userId)
    return reply.send({ data: task })
  })

  // POST /api/v1/tasks/:id/transition
  app.post('/:id/transition', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = TransitionTaskSchema.parse(req.body)
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()

    const currentStatus = task.status as TaskStatus
    const newStatus = body.status as TaskStatus
    const allowed = VALID_TRANSITIONS[currentStatus]
    if (!allowed.includes(newStatus)) {
      throw new ConflictError(`Cannot transition from ${currentStatus} to ${newStatus}`)
    }

    const updateData: Record<string, unknown> = { status: newStatus }

    if (newStatus === 'closed') {
      updateData.closeReason = (body as { closeReason: string }).closeReason
      updateData.resolvedAt = new Date()
    } else if (newStatus === 'done' || newStatus === 'linked_out') {
      updateData.resolvedAt = new Date()
    } else if (newStatus === 'monitoring') {
      const b = body as { monitoringIntervalDays: number; monitoringNextCheck: string }
      updateData.monitoringIntervalDays = b.monitoringIntervalDays
      updateData.monitoringNextCheck = new Date(b.monitoringNextCheck)
    } else if (newStatus === 'open' || newStatus === 'in_progress') {
      updateData.resolvedAt = null
    }

    const updated = await prisma.task.update({ where: { id }, data: updateData })
    await writeAudit({ entityType: 'Task', entityId: id, entityName: task.title, action: 'transition', actorUserId: req.userId, before: { status: currentStatus }, after: { status: newStatus } })
    enqueueOutboundTaskSync(id, 'transition', req.userId)
    return reply.send({ data: updated })
  })

  // POST /api/v1/tasks/:id/monitoring-check
  app.post('/:id/monitoring-check', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = MonitoringCheckSchema.parse(req.body)
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    if (task.status !== 'monitoring') throw new ConflictError('Task is not in monitoring status')

    // Bump next check: previous_monitoring_next_check + interval_days (option B)
    const base = task.monitoringNextCheck ?? new Date()
    const next = new Date(base)
    next.setDate(next.getDate() + (task.monitoringIntervalDays ?? 7))

    const [updated] = await prisma.$transaction([
      prisma.task.update({ where: { id }, data: { monitoringNextCheck: next } }),
      prisma.taskUpdate.create({
        data: {
          taskId: id,
          actorUserId: req.userId,
          body: `[Monitoring check — ${body.action === 'nothing_to_report' ? 'Nothing to report' : 'Needs action'}]\n\n${body.note}`,
        },
      }),
    ])
    return reply.send({ data: updated })
  })

  // POST /api/v1/tasks/:id/reorder
  app.post('/:id/reorder', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = ReorderTaskSchema.parse(req.body)
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    const updated = await prisma.task.update({ where: { id }, data: { orderIndex: body.orderIndex } })
    return reply.send({ data: updated })
  })

  // GET /api/v1/tasks/:id/updates
  app.get('/:id/updates', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    const updates = await prisma.taskUpdate.findMany({
      where: { taskId: id },
      orderBy: { createdAt: 'asc' },
      take: 500,
    })
    const truncated = updates.length === 500
    return reply.send({ data: updates, truncated })
  })

  // POST /api/v1/tasks/:id/updates
  app.post('/:id/updates', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = CreateTaskUpdateSchema.parse(req.body)
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    const update = await prisma.taskUpdate.create({
      data: {
        taskId: id,
        actorUserId: req.userId,
        body: body.body,
        followUpDate: body.followUpDate ? new Date(body.followUpDate) : null,
      },
    })
    return reply.code(201).send({ data: update })
  })

  // PATCH /api/v1/tasks/:taskId/updates/:updateId
  app.patch('/:taskId/updates/:updateId', { preHandler: requireAuth }, async (req, reply) => {
    const { taskId, updateId } = req.params as { taskId: string; updateId: string }
    const body = EditTaskUpdateSchema.parse(req.body)
    const existing = await prisma.taskUpdate.findUnique({ where: { id: updateId } })
    if (!existing || existing.taskId !== taskId) throw new NotFoundError()
    const updated = await prisma.taskUpdate.update({
      where: { id: updateId },
      data: { body: body.body, editedAt: new Date() },
    })
    return reply.send({ data: updated })
  })

  // DELETE /api/v1/tasks/:taskId/updates/:updateId
  app.delete('/:taskId/updates/:updateId', { preHandler: requireAuth }, async (req, reply) => {
    const { taskId, updateId } = req.params as { taskId: string; updateId: string }
    const existing = await prisma.taskUpdate.findUnique({ where: { id: updateId } })
    if (!existing || existing.taskId !== taskId) throw new NotFoundError()
    await prisma.taskUpdate.delete({ where: { id: updateId } })
    return reply.send({ data: null })
  })

  // GET /api/v1/tasks/:id/links
  app.get('/:id/links', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    const [linksFrom, linksTo] = await Promise.all([
      prisma.taskLink.findMany({ where: { sourceTaskId: id }, include: { targetTask: true } }),
      prisma.taskLink.findMany({ where: { targetTaskId: id }, include: { sourceTask: true } }),
    ])
    return reply.send({ data: { linksFrom, linksTo } })
  })

  // POST /api/v1/tasks/:id/links
  app.post('/:id/links', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = CreateTaskLinkSchema.parse(req.body)
    if (id === body.targetTaskId) throw new ValidationError('Cannot link a task to itself')
    const link = await prisma.taskLink.create({
      data: { sourceTaskId: id, targetTaskId: body.targetTaskId, linkType: body.linkType },
    }).catch(() => { throw new ConflictError('Link already exists') })
    return reply.code(201).send({ data: link })
  })

  // POST /api/v1/tasks/:id/links/create-and-link — create a new task and link in one transaction
  app.post('/:id/links/create-and-link', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const { linkType, title, description, priority, dueDate, mainProjectId, subProjectId } = req.body as {
      linkType: string
      title: string
      description?: string
      priority?: string
      dueDate?: string
      mainProjectId?: string
      subProjectId?: string
    }

    if (!title?.trim()) throw new ValidationError('Title is required')

    const sourceTask = await prisma.task.findUnique({ where: { id } })
    if (!sourceTask) throw new NotFoundError('Source task not found')

    const result = await prisma.$transaction(async (tx) => {
      const newTask = await tx.task.create({
        data: {
          title: title.trim(),
          description: description || null,
          priority: priority ?? 'medium',
          dueDate: dueDate ? new Date(dueDate) : null,
          mainProjectId: mainProjectId || sourceTask.mainProjectId || null,
          subProjectId: subProjectId || sourceTask.subProjectId || null,
          status: 'open',
        },
      })
      const link = await tx.taskLink.create({
        data: { sourceTaskId: id, targetTaskId: newTask.id, linkType },
      })
      return { task: newTask, link }
    })

    await writeAudit({ entityType: 'task', entityId: result.task.id, entityName: result.task.title, action: 'created', actorUserId: req.userId })

    return reply.code(201).send({ data: result })
  })

  // DELETE /api/v1/tasks/:id/links/:linkId
  app.delete('/:id/links/:linkId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, linkId } = req.params as { id: string; linkId: string }
    const link = await prisma.taskLink.findUnique({ where: { id: linkId } })
    if (!link || (link.sourceTaskId !== id && link.targetTaskId !== id)) throw new NotFoundError()
    await prisma.taskLink.delete({ where: { id: linkId } })
    return reply.send({ data: null })
  })

  // POST /api/v1/tasks/:id/delete — soft-delete
  app.post('/:id/delete', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    await prisma.task.update({ where: { id }, data: { deletedAt: new Date() } })
    await writeAudit({ entityType: 'task', entityId: id, entityName: task.title, action: 'delete', actorUserId: req.userId })
    enqueueOutboundTaskSync(id, 'delete', req.userId)
    return reply.send({ data: { id } })
  })

  // POST /api/v1/tasks/:id/restore-deleted
  app.post('/:id/restore-deleted', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    await prisma.task.update({ where: { id }, data: { deletedAt: null } })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/tasks/:id/delete-forever
  app.post('/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({ where: { id } })
    if (!task) throw new NotFoundError()
    await writeAudit({ entityType: 'task', entityId: id, entityName: task.title, action: 'hard-delete', actorUserId: req.userId })
    await prisma.task.delete({ where: { id } })
    return reply.status(204).send()
  })

  // GET /api/v1/tasks/:id/chain — ordered continues_in chain
  app.get('/:id/chain', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findUnique({
      where: { id },
      include: { mainProject: true, subProject: { include: { mainProject: true } } },
    })
    if (!task) throw new NotFoundError()

    // Walk backward (find predecessors via blocks/continues_in links pointing TO this task)
    // "continues_in" means sourceTask → targetTask (source is predecessor, target is continuation)
    const visited = new Set<string>()
    const chain: Array<{ task: typeof task; linkType: string | null; direction: 'self' | 'before' | 'after' }> = []

    // Find all tasks in the chain by following continues_in links
    const taskCache = new Map<string, typeof task>()
    taskCache.set(id, task)

    const getTask = async (taskId: string) => {
      if (taskCache.has(taskId)) return taskCache.get(taskId)!
      const t = await prisma.task.findUnique({
        where: { id: taskId },
        include: { mainProject: true, subProject: { include: { mainProject: true } } },
      })
      if (t) taskCache.set(taskId, t)
      return t
    }

    // Walk backward: find tasks where this task is the target of a continues_in link
    const walkBackward = async (taskId: string, depth = 0): Promise<string[]> => {
      if (depth > 20 || visited.has(taskId)) return []
      visited.add(taskId)
      const preds = await prisma.taskLink.findMany({
        where: { targetTaskId: taskId, linkType: 'continues_in' },
        select: { sourceTaskId: true },
      })
      const result: string[] = [taskId]
      for (const p of preds) {
        const above = await walkBackward(p.sourceTaskId, depth + 1)
        result.unshift(...above)
      }
      return result
    }

    // Walk forward: find tasks where this task is the source of a continues_in link
    const walkForward = async (taskId: string, depth = 0): Promise<string[]> => {
      if (depth > 20) return []
      const succs = await prisma.taskLink.findMany({
        where: { sourceTaskId: taskId, linkType: 'continues_in' },
        select: { targetTaskId: true },
      })
      const result: string[] = []
      for (const s of succs) {
        if (visited.has(s.targetTaskId)) break // cycle guard
        visited.add(s.targetTaskId)
        result.push(s.targetTaskId)
        const below = await walkForward(s.targetTaskId, depth + 1)
        result.push(...below)
      }
      return result
    }

    visited.clear()
    const backwardIds = await walkBackward(id)
    const forwardIds = await walkForward(id)

    const allIds = [...backwardIds, ...forwardIds.filter(x => x !== id)]
    if (allIds.length <= 1) {
      // No chain — return empty
      return reply.send({ data: [] })
    }

    const orderedTasks = await Promise.all(
      allIds.map(async (tid) => {
        const t = await getTask(tid)
        const project = t?.mainProject ?? t?.subProject?.mainProject
        return {
          id: tid,
          title: t?.title ?? '',
          status: t?.status ?? 'open',
          priority: t?.priority ?? 'medium',
          isCurrent: tid === id,
          projectName: project?.name ?? '',
          projectColorTag: project?.colorTag ?? 'zinc',
          createdAt: t?.createdAt?.toISOString() ?? null,
        }
      })
    )

    return reply.send({ data: orderedTasks })
  })
}

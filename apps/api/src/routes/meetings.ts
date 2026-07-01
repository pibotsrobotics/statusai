import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { NotFoundError } from '../lib/errors'
import { nextRefId } from '../lib/refId'
import { enqueueOutboundMeetingSync } from '../lib/googleHooks'

export async function meetingRoutes(app: FastifyInstance) {
  // GET /api/v1/meetings — list with optional filters
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const { mainProjectId, subProjectId, search, archived } = req.query as {
      mainProjectId?: string
      subProjectId?: string
      search?: string
      archived?: string
    }

    const isArchived = archived === 'true'

    const where: Record<string, unknown> = {
      archivedAt: isArchived ? { not: null } : null,
      deletedAt: null,
    }

    if (mainProjectId) where.mainProjectId = mainProjectId
    if (subProjectId) where.subProjectId = subProjectId

    let meetings = await prisma.meeting.findMany({
      where: where as any,
      include: { mainProject: true, subProject: { include: { mainProject: true } } },
      orderBy: { meetingDate: 'desc' },
      take: 200,
    })

    // v1 search: LIKE via JS filter (SQLite LIKE also fine but Prisma raw needed)
    if (search) {
      const q = search.toLowerCase()
      meetings = meetings.filter(m =>
        m.title.toLowerCase().includes(q) ||
        (m.content ?? '').toLowerCase().includes(q) ||
        (m.attendees ?? '').toLowerCase().includes(q)
      )
    }

    // Attach snippet for search results
    const data = meetings.map(m => {
      if (!search) return { ...m, snippet: null }
      const q = search.toLowerCase()
      const haystack = m.content ?? ''
      const idx = haystack.toLowerCase().indexOf(q)
      let snippet: string | null = null
      if (idx !== -1) {
        const start = Math.max(0, idx - 60)
        const end = Math.min(haystack.length, idx + search.length + 60)
        const raw = haystack.slice(start, end)
        snippet = (start > 0 ? '…' : '') +
          raw.replace(new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (match) => `<mark>${match}</mark>`) +
          (end < haystack.length ? '…' : '')
      }
      return { ...m, snippet }
    })

    return reply.send({ data })
  })

  // POST /api/v1/meetings — create
  app.post('/', { preHandler: requireAuth }, async (req, reply) => {
    const { title, meetingDate, attendees, content, mainProjectId, subProjectId } = req.body as {
      title: string
      meetingDate: string
      attendees?: string
      content?: string
      mainProjectId?: string
      subProjectId?: string
    }

    if (!title?.trim()) return reply.status(400).send({ error: 'Title is required' })
    if (!meetingDate) return reply.status(400).send({ error: 'Meeting date is required' })

    const refId = await nextRefId('MTG')
    const meeting = await prisma.meeting.create({
      data: {
        refId,
        title: title.trim(),
        meetingDate: new Date(meetingDate),
        attendees: attendees || null,
        content: content || null,
        mainProjectId: mainProjectId || null,
        subProjectId: subProjectId || null,
      },
      include: { mainProject: true, subProject: { include: { mainProject: true } } },
    })

    enqueueOutboundMeetingSync(meeting.id, 'create', req.userId)
    return reply.status(201).send({ data: meeting })
  })

  // GET /api/v1/meetings/:id
  app.get('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const meeting = await prisma.meeting.findUnique({
      where: { id },
      include: { mainProject: true, subProject: { include: { mainProject: true } } },
    })
    if (!meeting) throw new NotFoundError('Meeting not found')
    return reply.send({ data: meeting })
  })

  // PATCH /api/v1/meetings/:id
  app.patch('/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const { title, meetingDate, attendees, content, mainProjectId, subProjectId } = req.body as {
      title?: string
      meetingDate?: string
      attendees?: string
      content?: string
      mainProjectId?: string
      subProjectId?: string
    }

    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')

    const meeting = await prisma.meeting.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(meetingDate !== undefined ? { meetingDate: new Date(meetingDate) } : {}),
        ...(attendees !== undefined ? { attendees: attendees || null } : {}),
        ...(content !== undefined ? { content: content || null } : {}),
        ...(mainProjectId !== undefined ? { mainProjectId: mainProjectId || null } : {}),
        ...(subProjectId !== undefined ? { subProjectId: subProjectId || null } : {}),
      },
      include: { mainProject: true, subProject: { include: { mainProject: true } } },
    })

    enqueueOutboundMeetingSync(meeting.id, 'update', req.userId)
    return reply.send({ data: meeting })
  })

  // POST /api/v1/meetings/:id/archive
  app.post('/:id/archive', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')

    const meeting = await prisma.meeting.update({
      where: { id },
      data: { archivedAt: new Date() },
    })
    enqueueOutboundMeetingSync(id, 'delete', req.userId)
    return reply.send({ data: meeting })
  })

  // POST /api/v1/meetings/:id/restore
  app.post('/:id/restore', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')
    const meeting = await prisma.meeting.update({ where: { id }, data: { archivedAt: null } })
    return reply.send({ data: meeting })
  })

  // POST /api/v1/meetings/:id/delete — soft-delete
  app.post('/:id/delete', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')
    await prisma.meeting.update({ where: { id }, data: { deletedAt: new Date() } })
    enqueueOutboundMeetingSync(id, 'delete', req.userId)
    return reply.send({ data: { id } })
  })

  // POST /api/v1/meetings/:id/restore-deleted
  app.post('/:id/restore-deleted', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')
    await prisma.meeting.update({ where: { id }, data: { deletedAt: null, archivedAt: null } })
    return reply.send({ data: { id } })
  })

  // POST /api/v1/meetings/:id/delete-forever
  app.post('/:id/delete-forever', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.meeting.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError('Meeting not found')
    await prisma.meeting.delete({ where: { id } })
    return reply.status(204).send()
  })
}

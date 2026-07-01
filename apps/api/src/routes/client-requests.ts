import type { FastifyInstance } from 'fastify'
import { requireAdmin } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { NotFoundError } from '../lib/errors'

const REQUEST_INCLUDE = {
  client: { select: { id: true, name: true, company: true, email: true } },
  mainProject: { select: { id: true, name: true, colorTag: true } },
  linkedTask: { select: { id: true, title: true, status: true, priority: true } },
  linkedMeeting: { select: { id: true, title: true, meetingDate: true } },
  linkedReport: { select: { id: true, title: true, createdAt: true } },
}

/** Build a readable "From" line for auto-created entities */
function fromLine(clientName: string, projectName: string | null) {
  return projectName ? `From: ${clientName} · ${projectName}` : `From: ${clientName}`
}

/** Auto-create a Task, Meeting, or Report when a request is accepted */
async function maybeCreateLinkedEntity(request: {
  id: string
  title: string
  description: string | null
  mainProjectId: string | null
  linkedTaskId: string | null
  linkedMeetingId: string | null
  linkedReportId: string | null
  requestType: string
  clientId: string
}) {
  // Only create if: no entity linked yet, has a project, and type is task/meeting/report
  if (!request.mainProjectId) return
  if (!['task', 'meeting', 'report'].includes(request.requestType)) return
  if (request.linkedTaskId || request.linkedMeetingId || request.linkedReportId) return

  const client = await prisma.client.findUnique({
    where: { id: request.clientId },
    select: { name: true },
  })
  const project = await prisma.mainProject.findUnique({
    where: { id: request.mainProjectId },
    select: { name: true },
  })

  const header = fromLine(client?.name ?? 'Client', project?.name ?? null)
  const body = request.description ? `${header}\n\n${request.description}` : header

  if (request.requestType === 'task') {
    const task = await prisma.task.create({
      data: {
        mainProjectId: request.mainProjectId,
        title: request.title,
        description: body,
        status: 'open',
        priority: 'medium',
        assignedClientId: request.clientId,
      },
    })
    await prisma.clientRequest.update({
      where: { id: request.id },
      data: { linkedTaskId: task.id },
    })
  } else if (request.requestType === 'meeting') {
    const meeting = await prisma.meeting.create({
      data: {
        mainProjectId: request.mainProjectId,
        title: request.title,
        meetingDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // default: 1 week out
        attendees: client?.name ?? '',
        content: body,
      },
    })
    await prisma.clientRequest.update({
      where: { id: request.id },
      data: { linkedMeetingId: meeting.id },
    })
  } else if (request.requestType === 'report') {
    const report = await prisma.report.create({
      data: {
        mainProjectId: request.mainProjectId,
        title: request.title,
        body,
      },
    })
    await prisma.clientRequest.update({
      where: { id: request.id },
      data: { linkedReportId: report.id },
    })
  }
}

export async function clientRequestRoutes(app: FastifyInstance) {
  // GET /api/v1/client-requests
  app.get('/', { preHandler: requireAdmin }, async (req, reply) => {
    const q = req.query as { status?: string; clientId?: string }
    const where: Record<string, unknown> = {}
    if (q.status) where.status = q.status
    if (q.clientId) where.clientId = q.clientId

    const requests = await prisma.clientRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: 'desc' },
    })
    return reply.send({ data: requests })
  })

  // GET /api/v1/client-requests/pending-count
  app.get('/pending-count', { preHandler: requireAdmin }, async (req, reply) => {
    const count = await prisma.clientRequest.count({ where: { status: 'pending' } })
    return reply.send({ data: { count } })
  })

  // GET /api/v1/client-requests/:id
  app.get('/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const request = await prisma.clientRequest.findUnique({ where: { id }, include: REQUEST_INCLUDE })
    if (!request) throw new NotFoundError()
    return reply.send({ data: request })
  })

  // PATCH /api/v1/client-requests/:id
  app.patch('/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = req.body as { status?: string; adminNotes?: string }
    const validStatuses = ['pending', 'accepted', 'in_progress', 'completed', 'rejected']
    if (body.status && !validStatuses.includes(body.status)) {
      return reply.code(400).send({ error: 'Invalid status' })
    }

    const existing = await prisma.clientRequest.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()

    // When first moving to accepted/in_progress, create the linked entity
    const isFirstAccept = body.status && ['accepted', 'in_progress'].includes(body.status)
      && !['accepted', 'in_progress', 'completed'].includes(existing.status)

    if (isFirstAccept) {
      await maybeCreateLinkedEntity(existing)
    }

    // When completing the request, also mark linked task as done
    if (body.status === 'completed' && existing.linkedTaskId) {
      await prisma.task.update({
        where: { id: existing.linkedTaskId },
        data: { status: 'done', resolvedAt: new Date() },
      })
    }

    const updated = await prisma.clientRequest.update({
      where: { id },
      data: {
        ...(body.status && { status: body.status }),
        ...(body.adminNotes !== undefined && { adminNotes: body.adminNotes }),
      },
      include: REQUEST_INCLUDE,
    })
    return reply.send({ data: updated })
  })

  // DELETE /api/v1/client-requests/:id
  app.delete('/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.clientRequest.findUnique({ where: { id } })
    if (!existing) throw new NotFoundError()
    await prisma.clientRequest.delete({ where: { id } })
    return reply.status(204).send()
  })
}

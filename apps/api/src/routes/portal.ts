import type { FastifyInstance } from 'fastify'
import { requireClientAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'
import { NotFoundError, ForbiddenError } from '../lib/errors'

export async function portalRoutes(app: FastifyInstance) {
  // GET /api/v1/portal/me — client's own profile + linked projects
  app.get('/me', { preHandler: requireClientAuth }, async (req, reply) => {
    const clientId = req.userClientId!
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: {
        projectClients: {
          include: {
            mainProject: { select: { id: true, name: true, colorTag: true, status: true } },
            subProject: {
              select: {
                id: true, name: true, status: true,
                mainProject: { select: { id: true, name: true, colorTag: true } },
              },
            },
          },
        },
      },
    })
    if (!client) throw new NotFoundError()
    return reply.send({ data: client })
  })

  // GET /api/v1/portal/projects — projects the client is linked to
  app.get('/projects', { preHandler: requireClientAuth }, async (req, reply) => {
    const clientId = req.userClientId!
    // Get all distinct main projects this client is linked to
    const links = await prisma.projectClient.findMany({
      where: { clientId },
      include: {
        mainProject: {
          include: {
            subProjects: { where: { deletedAt: null, archivedAt: null }, orderBy: { orderIndex: 'asc' } },
          },
        },
        subProject: {
          include: {
            mainProject: {
              include: {
                subProjects: { where: { deletedAt: null, archivedAt: null }, orderBy: { orderIndex: 'asc' } },
              },
            },
          },
        },
      },
    })

    // Deduplicate main projects, filtering out deleted/archived
    const projectMap = new Map<string, any>()
    for (const link of links) {
      const mp = link.mainProject ?? link.subProject?.mainProject
      if (mp && !mp.deletedAt && !mp.archivedAt && !projectMap.has(mp.id)) {
        projectMap.set(mp.id, mp)
      }
    }

    return reply.send({ data: Array.from(projectMap.values()) })
  })

  // GET /api/v1/portal/projects/:id — project detail (read-only, client-scoped)
  app.get('/projects/:id', { preHandler: requireClientAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const clientId = req.userClientId!

    // Verify client is linked to this project
    const access = await prisma.projectClient.findFirst({
      where: {
        clientId,
        OR: [
          { mainProjectId: id },
          { subProject: { mainProjectId: id } },
        ],
      },
    })
    if (!access) throw new ForbiddenError('Not linked to this project')

    const mp = await prisma.mainProject.findUnique({
      where: { id, deletedAt: null },
      include: {
        subProjects: { where: { deletedAt: null, archivedAt: null }, orderBy: { orderIndex: 'asc' } },
        tasks: {
          where: { deletedAt: null },
          orderBy: [{ subProjectId: 'asc' }, { orderIndex: 'asc' }],
          include: { subProject: { select: { id: true, name: true } } },
        },
        reports: { orderBy: { createdAt: 'desc' }, take: 20 },
        meetings: {
          where: { deletedAt: null, archivedAt: null },
          orderBy: { meetingDate: 'desc' },
          take: 20,
          include: { subProject: { select: { id: true, name: true } } },
        },
      },
    })
    if (!mp) throw new NotFoundError()
    return reply.send({ data: mp })
  })

  // GET /api/v1/portal/projects/:id/entities — fetch tasks/meetings/reports for entity reference picker
  app.get('/projects/:id/entities', { preHandler: requireClientAuth }, async (req, reply) => {
    const clientId = req.userClientId!
    const { id } = req.params as { id: string }

    // Verify access
    const access = await prisma.projectClient.findFirst({
      where: { clientId, OR: [{ mainProjectId: id }, { subProject: { mainProjectId: id } }] },
    })
    if (!access) return reply.code(403).send({ error: 'No access to that project' })

    const [tasks, meetings, reports] = await Promise.all([
      prisma.task.findMany({
        where: { mainProjectId: id, deletedAt: null },
        select: { id: true, title: true, status: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.meeting.findMany({
        where: { mainProjectId: id, deletedAt: null },
        select: { id: true, title: true, meetingDate: true },
        orderBy: { meetingDate: 'desc' },
        take: 50,
      }),
      prisma.report.findMany({
        where: { mainProjectId: id },
        select: { id: true, title: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ])

    return reply.send({ data: { tasks, meetings, reports } })
  })

  // GET /api/v1/portal/requests — client's submitted requests
  app.get('/requests', { preHandler: requireClientAuth }, async (req, reply) => {
    const clientId = req.userClientId!
    const requests = await prisma.clientRequest.findMany({
      where: { clientId },
      include: {
        mainProject: { select: { id: true, name: true, colorTag: true } },
        linkedTask: { select: { id: true, title: true, status: true, priority: true } },
        linkedMeeting: { select: { id: true, title: true, meetingDate: true } },
        linkedReport: { select: { id: true, title: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    return reply.send({ data: requests })
  })

  // POST /api/v1/portal/requests — submit a new request
  app.post('/requests', { preHandler: requireClientAuth }, async (req, reply) => {
    const clientId = req.userClientId!
    const body = req.body as {
      requestType: string
      title: string
      description?: string
      mainProjectId?: string
      refEntityType?: string
      refEntityId?: string
    }

    if (!body.title?.trim()) return reply.code(400).send({ error: 'Title is required' })
    const validTypes = ['task', 'meeting', 'report', 'question', 'other']
    if (!validTypes.includes(body.requestType)) {
      return reply.code(400).send({ error: 'Invalid request type' })
    }

    // If projectId provided, verify client has access
    if (body.mainProjectId) {
      const access = await prisma.projectClient.findFirst({
        where: { clientId, OR: [{ mainProjectId: body.mainProjectId }, { subProject: { mainProjectId: body.mainProjectId } }] },
      })
      if (!access) return reply.code(403).send({ error: 'No access to that project' })
    }

    // Validate refEntityType if provided
    const validRefTypes = ['task', 'meeting', 'report']
    if (body.refEntityType && !validRefTypes.includes(body.refEntityType)) {
      return reply.code(400).send({ error: 'Invalid refEntityType' })
    }
    if (body.refEntityType && !body.refEntityId) {
      return reply.code(400).send({ error: 'refEntityId is required when refEntityType is set' })
    }

    const request = await prisma.clientRequest.create({
      data: {
        clientId,
        mainProjectId: body.mainProjectId ?? null,
        requestType: body.requestType,
        title: body.title.trim(),
        description: body.description?.trim() ?? null,
        status: 'pending',
        refEntityType: body.refEntityType ?? null,
        refEntityId: body.refEntityId ?? null,
      },
      include: { mainProject: { select: { id: true, name: true, colorTag: true } } },
    })
    return reply.code(201).send({ data: request })
  })
}

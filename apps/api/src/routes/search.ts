import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { prisma } from '../lib/prisma'

export async function searchRoutes(app: FastifyInstance) {
  // GET /api/v1/search?q=
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    const { q } = req.query as { q?: string }
    const term = (q ?? '').trim()
    if (!term || term.length < 1) {
      return reply.send({ data: { mainProjects: [], subProjects: [], tasks: [], clients: [] } })
    }

    const [mainProjects, subProjects, tasks, clients, meetings, reports] = await Promise.all([
      prisma.mainProject.findMany({
        where: { archivedAt: null, deletedAt: null, name: { contains: term, mode: 'insensitive' } },
        take: 5,
        select: { id: true, name: true, colorTag: true, status: true },
      }),
      prisma.subProject.findMany({
        where: { archivedAt: null, deletedAt: null, name: { contains: term, mode: 'insensitive' } },
        take: 5,
        include: { mainProject: { select: { name: true, colorTag: true } } },
      }),
      prisma.task.findMany({
        where: {
          deletedAt: null,
          status: { notIn: ['done', 'closed', 'linked_out'] },
          OR: [{ title: { contains: term, mode: 'insensitive' } }, { description: { contains: term, mode: 'insensitive' } }],
        },
        take: 8,
        include: {
          mainProject: { select: { name: true, colorTag: true } },
          subProject: { select: { name: true, mainProject: { select: { name: true, colorTag: true } } } },
        },
      }),
      prisma.client.findMany({
        where: {
          archivedAt: null,
          deletedAt: null,
          OR: [{ name: { contains: term, mode: 'insensitive' } }, { company: { contains: term, mode: 'insensitive' } }],
        },
        take: 5,
        select: { id: true, name: true, company: true },
      }),
      prisma.meeting.findMany({
        where: {
          archivedAt: null,
          deletedAt: null,
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { content: { contains: term, mode: 'insensitive' } },
            { attendees: { contains: term, mode: 'insensitive' } },
          ],
        },
        take: 5,
        include: {
          mainProject: { select: { name: true, colorTag: true } },
          subProject: { select: { name: true, mainProject: { select: { name: true, colorTag: true } } } },
        },
      }),
      prisma.report.findMany({
        // Report has no deletedAt / archivedAt — no soft-delete column on this model.
        where: {
          OR: [{ title: { contains: term, mode: 'insensitive' } }, { body: { contains: term, mode: 'insensitive' } }],
        },
        take: 5,
        include: {
          mainProject: { select: { name: true, colorTag: true } },
          subProject: { select: { name: true, mainProject: { select: { name: true, colorTag: true } } } },
        },
      }),
    ])

    return reply.send({
      data: {
        mainProjects: mainProjects.map((p) => ({
          id: p.id, name: p.name, colorTag: p.colorTag, status: p.status, type: 'main_project',
        })),
        subProjects: subProjects.map((sp) => ({
          id: sp.id, name: sp.name, status: sp.status, type: 'sub_project',
          mainProjectId: sp.mainProjectId,
          subtitle: sp.mainProject.name,
          colorTag: sp.mainProject.colorTag,
        })),
        tasks: tasks.map((t) => {
          const project = t.mainProject ?? t.subProject?.mainProject
          return {
            id: t.id, title: t.title, status: t.status, type: 'task',
            projectName: project?.name ?? '',
            colorTag: project?.colorTag ?? 'zinc',
            subProjectId: t.subProjectId,
            mainProjectId: t.mainProjectId,
          }
        }),
        clients: clients.map((c) => ({ ...c, type: 'client' })),
        meetings: meetings.map((m) => {
          const project = m.mainProject ?? m.subProject?.mainProject
          return {
            id: m.id,
            title: m.title,
            meetingDate: m.meetingDate,
            type: 'meeting',
            projectName: project?.name ?? '',
            colorTag: project?.colorTag ?? 'zinc',
            mainProjectId: m.mainProjectId,
            subProjectId: m.subProjectId,
          }
        }),
        reports: reports.map((r) => {
          const project = r.mainProject ?? r.subProject?.mainProject
          return {
            id: r.id,
            title: r.title,
            type: 'report',
            projectName: project?.name ?? '',
            colorTag: project?.colorTag ?? 'zinc',
            mainProjectId: r.mainProjectId,
            subProjectId: r.subProjectId,
          }
        }),
      },
    })
  })

  // GET /api/v1/activity
  app.get('/activity', { preHandler: requireAuth }, async (req, reply) => {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { actor: { select: { id: true, name: true, email: true } } },
    })
    return reply.send({ data: logs })
  })
}

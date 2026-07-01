import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma'

export async function healthRoutes(app: FastifyInstance) {
  app.get('/', async (req, reply) => {
    return reply.send({
      name: 'Machine v2 API',
      version: '1.0.0',
      routes: [
        'POST   /api/v1/auth/login',
        'GET    /api/v1/auth/me',
        'POST   /api/v1/auth/logout',
        'POST   /api/v1/auth/change-password',
        'GET    /api/v1/main-projects',
        'POST   /api/v1/main-projects',
        'GET    /api/v1/main-projects/:id',
        'PATCH  /api/v1/main-projects/:id',
        'POST   /api/v1/main-projects/:id/archive',
        'POST   /api/v1/main-projects/:id/restore',
        'GET    /api/v1/main-projects/:id/sub-projects',
        'POST   /api/v1/main-projects/:id/sub-projects',
        'GET    /api/v1/main-projects/:id/clients',
        'POST   /api/v1/main-projects/:id/clients',
        'GET    /api/v1/main-projects/:id/tasks',
        'POST   /api/v1/main-projects/:id/tasks',
        'GET    /api/v1/main-projects/:id/reports',
        'POST   /api/v1/main-projects/:id/reports',
        'GET    /api/v1/sub-projects/:id',
        'PATCH  /api/v1/sub-projects/:id',
        'POST   /api/v1/sub-projects/:id/archive',
        'POST   /api/v1/sub-projects/:id/restore',
        'POST   /api/v1/sub-projects/:id/reorder',
        'GET    /api/v1/sub-projects/:id/clients',
        'POST   /api/v1/sub-projects/:id/clients',
        'PATCH  /api/v1/sub-projects/:id/clients/:clientId',
        'DELETE /api/v1/sub-projects/:id/clients/:clientId',
        'POST   /api/v1/sub-projects/:id/promote-owner',
        'GET    /api/v1/sub-projects/:id/tasks',
        'POST   /api/v1/sub-projects/:id/tasks',
        'GET    /api/v1/sub-projects/:id/reports',
        'GET    /api/v1/clients',
        'POST   /api/v1/clients',
        'GET    /api/v1/clients/:id',
        'PATCH  /api/v1/clients/:id',
        'POST   /api/v1/clients/:id/archive',
        'POST   /api/v1/clients/:id/restore',
        'GET    /api/v1/tasks/:id',
        'PATCH  /api/v1/tasks/:id',
        'POST   /api/v1/tasks/:id/transition',
        'POST   /api/v1/tasks/:id/monitoring-check',
        'POST   /api/v1/tasks/:id/reorder',
        'GET    /api/v1/tasks/:id/updates',
        'POST   /api/v1/tasks/:id/updates',
        'PATCH  /api/v1/tasks/:taskId/updates/:updateId',
        'DELETE /api/v1/tasks/:taskId/updates/:updateId',
        'GET    /api/v1/tasks/:id/links',
        'POST   /api/v1/tasks/:id/links',
        'DELETE /api/v1/tasks/:id/links/:linkId',
        'GET    /api/v1/focus',
        'GET    /api/v1/reports/:id',
        'PATCH  /api/v1/reports/:id',
        'DELETE /api/v1/reports/:id',
        'GET    /api/v1/reports/draft',
        'GET    /health',
      ],
    })
  })

  app.get('/health', async (req, reply) => {
    await prisma.$queryRaw`SELECT 1`
    return reply.send({ status: 'ok', ts: new Date().toISOString() })
  })
}

import Fastify from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyCors from '@fastify/cors'
import fastifyRateLimit from '@fastify/rate-limit'
import { env } from './lib/env'
import { AppError } from './lib/errors'
import { authRoutes } from './routes/auth'
import { healthRoutes } from './routes/health'
import { mainProjectRoutes } from './routes/main-projects'
import { subProjectRoutes } from './routes/sub-projects'
import { clientRoutes } from './routes/clients'
import { taskRoutes } from './routes/tasks'
import { focusRoutes } from './routes/focus'
import { reportRoutes } from './routes/reports'
import { dashboardRoutes } from './routes/dashboard'
import { searchRoutes } from './routes/search'
import { meetingRoutes } from './routes/meetings'
import { recentlyDeletedRoutes } from './routes/recently-deleted'
import { portalRoutes } from './routes/portal'
import { clientRequestRoutes } from './routes/client-requests'
import { logsRoutes } from './routes/logs'
import { backupRoutes } from './routes/backups'
import { calendarRoutes } from './routes/calendar'
import { settingsRoutes } from './routes/settings'
import { realtimeRoutes } from './routes/realtime'
import { cronRoutes } from './routes/cron'
import { ZodError } from 'zod'

export function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: 'info' },
  })

  // Plugins
  app.register(fastifyCookie)
  // CORS — accepts a comma-separated list in CORS_ORIGIN so prod can allow
  // both its render.com web origin and (optionally) a custom domain.
  // localhost origins are always allowed in non-production for dev tooling.
  const allowedOrigins = new Set(
    env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean),
  )
  app.register(fastifyCors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true) // server-to-server, curl, healthchecks
      if (env.NODE_ENV !== 'production' && /^https?:\/\/localhost(:\d+)?$/.test(origin)) {
        return cb(null, true)
      }
      if (allowedOrigins.has(origin)) return cb(null, true)
      cb(new Error(`Origin not allowed: ${origin}`), false)
    },
    credentials: true,
  })

  if (env.NODE_ENV !== 'test') {
    app.register(fastifyRateLimit, {
      max: 100,
      timeWindow: '1 minute',
    })
  }

  // Error handler
  app.setErrorHandler((error, req, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.code })
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'Validation error', details: error.errors })
    }
    app.log.error(error)
    return reply.code(500).send({ error: 'Internal server error' })
  })

  // Routes
  // healthRoutes registers GET / (route listing) at root AND a duplicate
  // health probe at /api/v1/health. The latter lives under /api/v1 because
  // ad-blockers (Brave Shields, uBlock) block plain `/health` as a tracking
  // pattern in production. /api/v1/health isn't on those filter lists.
  app.register(healthRoutes)
  app.register(healthRoutes, { prefix: '/api/v1' })
  app.register(authRoutes, { prefix: '/api/v1/auth' })
  app.register(mainProjectRoutes, { prefix: '/api/v1/main-projects' })
  app.register(subProjectRoutes, { prefix: '/api/v1/sub-projects' })
  app.register(clientRoutes, { prefix: '/api/v1/clients' })
  app.register(taskRoutes, { prefix: '/api/v1/tasks' })
  app.register(focusRoutes, { prefix: '/api/v1/focus' })
  app.register(reportRoutes, { prefix: '/api/v1/reports' })
  app.register(dashboardRoutes, { prefix: '/api/v1/dashboard' })
  app.register(searchRoutes, { prefix: '/api/v1/search' })
  app.register(meetingRoutes, { prefix: '/api/v1/meetings' })
  app.register(recentlyDeletedRoutes, { prefix: '/api/v1/recently-deleted' })
  app.register(portalRoutes, { prefix: '/api/v1/portal' })
  app.register(clientRequestRoutes, { prefix: '/api/v1/client-requests' })
  app.register(logsRoutes, { prefix: '/api/v1/logs' })
  app.register(backupRoutes, { prefix: '/api/v1/backups' })
  app.register(calendarRoutes, { prefix: '/api/v1/calendar' })
  app.register(settingsRoutes, { prefix: '/api/v1/settings' })
  app.register(realtimeRoutes, { prefix: '/api/v1/realtime' })
  app.register(cronRoutes, { prefix: '/api/v1/cron' })

  return app
}

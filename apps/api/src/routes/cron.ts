import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { runSyncForAllUsers } from '../services/google/cron'
import { execSync } from 'child_process'
import path from 'path'
import { env } from '../lib/env'

const REPO_ROOT  = path.resolve(__dirname, '../../../..')
const SCRIPTS    = path.join(REPO_ROOT, 'packages/db/scripts')
const TSX        = path.join(REPO_ROOT, 'packages/db/node_modules/.bin/tsx')

function runScript(name: string) {
  const script = path.join(SCRIPTS, `${name}.ts`)
  const childEnv = { ...process.env, DATABASE_URL: process.env.DATABASE_URL }
  execSync(`"${TSX}" "${script}"`, { stdio: 'inherit', env: childEnv })
}

export async function cronRoutes(app: FastifyInstance) {
  app.post('/', async (req: FastifyRequest, reply: FastifyReply) => {
    // Vercel Cron sends a Bearer token in the Authorization header.
    // Ensure you set CRON_SECRET in your environment variables.
    const authHeader = req.headers.authorization
    const expectedAuth = `Bearer ${process.env.CRON_SECRET || 'dev-cron-secret'}`

    if (authHeader !== expectedAuth && process.env.NODE_ENV === 'production') {
      return reply.code(401).send({ error: 'Unauthorized' })
    }

    try {
      console.info('[cron] Running Google Calendar sync...')
      await runSyncForAllUsers()
      console.info('[cron] Google Calendar sync complete.')

      // Optionally, we could run the backup/purge here based on a query parameter
      // e.g. /api/v1/cron?type=daily for daily tasks, but we'll run them all for now.
      console.info('[cron] Starting daily backup…')
      try {
        runScript('backup')
        console.info('[cron] Backup complete.')
      } catch (e) {
        console.error('[cron] Backup FAILED:', e)
      }

      console.info('[cron] Starting purge of records deleted > 30 days…')
      try {
        runScript('purge')
        console.info('[cron] Purge complete.')
      } catch (e) {
        console.error('[cron] Purge FAILED:', e)
      }

      return reply.send({ success: true })
    } catch (err: any) {
      app.log.error(err)
      return reply.code(500).send({ error: err.message })
    }
  })
}

/**
 * cron.ts — Scheduled background jobs for the Machine API.
 *
 * Jobs:
 *   03:00 daily — backup the database, then purge hard-deleted records.
 *
 * Imported once in index.ts at startup.
 */

import cron from 'node-cron'
import { execSync } from 'child_process'
import path from 'path'
import { startCalendarCron } from './services/google/cron'

const REPO_ROOT  = path.resolve(__dirname, '../../..')
const SCRIPTS    = path.join(REPO_ROOT, 'packages/db/scripts')
const TSX        = path.join(REPO_ROOT, 'packages/db/node_modules/.bin/tsx')

function runScript(name: string) {
  const script = path.join(SCRIPTS, `${name}.ts`)
  const env = { ...process.env, DATABASE_URL: process.env.DATABASE_URL }
  execSync(`"${TSX}" "${script}"`, { stdio: 'inherit', env })
}

export function startCronJobs() {
  // Daily at 03:00 — backup then purge
  cron.schedule('0 3 * * *', () => {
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
  }, {
    timezone: 'UTC',
  })

  console.info('[cron] Scheduled: daily backup + purge at 03:00 UTC')

  startCalendarCron()
}

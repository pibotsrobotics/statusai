/**
 * restore.ts — Restore a Machine backup over the live database.
 *
 * Steps:
 *   1. Verify the backup file exists and passes PRAGMA integrity_check.
 *   2. Print a warning that the API should be stopped.
 *   3. Ask for confirmation (pass --yes to skip).
 *   4. Copy the backup file over data.db.
 *   5. Verify the restored DB also passes integrity_check.
 *
 * Usage:
 *   pnpm db:restore backups/2025-06-12-0300.db
 *   pnpm db:restore backups/2025-06-12-0300.db --yes
 */

import { execSync } from 'child_process'
import { existsSync, copyFileSync } from 'fs'
import { createInterface } from 'readline'
import path from 'path'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const DB_URL    = process.env.DATABASE_URL ?? `file:${path.join(REPO_ROOT, 'data.db')}`
const DB_PATH   = DB_URL.replace(/^file:/, '')

function log(msg: string)  { console.log(`[restore] ${msg}`) }
function err(msg: string)  { console.error(`[restore] ERROR: ${msg}`) }

function integrityCheck(file: string): boolean {
  try {
    const result = execSync(`sqlite3 "${file}" "PRAGMA integrity_check;"`, { encoding: 'utf-8' }).trim()
    return result === 'ok'
  } catch {
    return false
  }
}

async function confirm(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close()
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes')
    })
  })
}

async function main() {
  const args = process.argv.slice(2)
  const skipConfirm = args.includes('--yes')
  const backupFile = args.find(a => !a.startsWith('--'))

  if (!backupFile) {
    console.error('Usage: pnpm db:restore <backup-file> [--yes]')
    process.exit(1)
  }

  const backupPath = path.resolve(backupFile)

  if (!existsSync(backupPath)) {
    err(`Backup file not found: ${backupPath}`)
    process.exit(1)
  }

  log(`Checking integrity of backup: ${backupPath}`)
  if (!integrityCheck(backupPath)) {
    err('Backup integrity check FAILED. Aborting — database not touched.')
    process.exit(1)
  }
  log('Backup integrity check passed.')

  console.log('')
  console.log('⚠️  WARNING: This will OVERWRITE the current database:')
  console.log(`   Target: ${DB_PATH}`)
  console.log(`   Source: ${backupPath}`)
  console.log('   The API server should be stopped before proceeding.')
  console.log('')

  if (!skipConfirm) {
    const ok = await confirm('Continue? [y/N] ')
    if (!ok) {
      log('Aborted.')
      process.exit(0)
    }
  }

  log(`Restoring ${backupPath} → ${DB_PATH}`)
  copyFileSync(backupPath, DB_PATH)

  log('Verifying restored database…')
  if (!integrityCheck(DB_PATH)) {
    err('Restored database integrity check FAILED! Your backup may be corrupt.')
    process.exit(1)
  }

  log('Restore complete. Database integrity verified ✓')
}

main().catch(e => {
  console.error('[restore] Unexpected error:', e)
  process.exit(1)
})

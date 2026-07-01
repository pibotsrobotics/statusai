/**
 * backup.ts — Safe online backup of the Machine SQLite database.
 *
 * Uses the sqlite3 CLI `.backup` command which is safe on a live database
 * (it acquires a shared lock per page, not an exclusive lock on the whole file).
 *
 * Output : backups/YYYY-MM-DD-HHmm.db  (relative to repo root)
 * Retention: keeps the last 7 daily backups, deletes older ones.
 *
 * Usage:
 *   pnpm db:backup
 *   DATABASE_URL="file:/path/to/data.db" pnpm db:backup
 */

import { execSync } from 'child_process'
import { existsSync, readdirSync, unlinkSync, mkdirSync } from 'fs'
import path from 'path'

// ── Resolve paths ─────────────────────────────────────────────────────────────

const REPO_ROOT = path.resolve(__dirname, '../../..')
const DB_URL    = process.env.DATABASE_URL ?? `file:${path.join(REPO_ROOT, 'data.db')}`
const DB_PATH   = DB_URL.replace(/^file:/, '')
const BACKUPS   = path.join(REPO_ROOT, 'backups')
const KEEP      = 7   // retain this many backups

// ── Helpers ───────────────────────────────────────────────────────────────────

function pad(n: number) { return String(n).padStart(2, '0') }

function timestamp() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

function log(msg: string) { console.log(`[backup] ${msg}`) }

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  if (!existsSync(DB_PATH)) {
    console.error(`[backup] ERROR: database not found at ${DB_PATH}`)
    process.exit(1)
  }

  mkdirSync(BACKUPS, { recursive: true })

  const outFile = path.join(BACKUPS, `${timestamp()}.db`)
  log(`Backing up ${DB_PATH} → ${outFile}`)

  // sqlite3 online backup — safe on a running DB
  execSync(`sqlite3 "${DB_PATH}" ".backup '${outFile}'"`, { stdio: 'inherit' })

  // Integrity check on the new backup
  log('Running integrity check on backup…')
  const result = execSync(`sqlite3 "${outFile}" "PRAGMA integrity_check;"`, { encoding: 'utf-8' }).trim()
  if (result !== 'ok') {
    console.error(`[backup] INTEGRITY CHECK FAILED: ${result}`)
    unlinkSync(outFile)
    process.exit(1)
  }
  log(`Integrity check passed (${result})`)

  // Retention: delete backups beyond KEEP
  const all = readdirSync(BACKUPS)
    .filter(f => f.endsWith('.db'))
    .sort()           // lexicographic order = chronological for YYYY-MM-DD-HHmm format

  const toDelete = all.slice(0, Math.max(0, all.length - KEEP))
  for (const f of toDelete) {
    const full = path.join(BACKUPS, f)
    unlinkSync(full)
    log(`Deleted old backup: ${f}`)
  }

  log(`Done. Backup saved to ${outFile}`)
  log(`Retaining ${Math.min(all.length, KEEP)} backup(s).`)
}

main().catch(err => {
  console.error('[backup] Unexpected error:', err)
  process.exit(1)
})

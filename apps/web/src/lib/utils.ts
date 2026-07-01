import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getCookie(name: string): string | undefined {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : undefined
}

export function formatRelative(date: string | Date): string {
  const d = new Date(date)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  const mins = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: days > 365 ? 'numeric' : undefined })
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—'
  return new Date(date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function isOverdue(date: string | Date | null | undefined, status?: string): boolean {
  if (!date || !status) return false
  if (['done', 'closed', 'linked_out'].includes(status)) return false
  return new Date(date) < new Date()
}

export function getInitials(name: string): string {
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

export function activitySentence(log: { entityType: string; entityName: string | null; action: string; actor?: { name: string | null; email: string } | null }): string {
  const who = log.actor?.name || log.actor?.email || 'Someone'
  const what = log.entityName ? `"${log.entityName}"` : `a ${log.entityType.toLowerCase()}`
  const actionMap: Record<string, string> = {
    create: 'created', update: 'updated', archive: 'archived', restore: 'restored',
    transition: 'changed status of', promote_owner: 'changed owner of', role_change: 'changed role in',
  }
  return `${who} ${actionMap[log.action] ?? log.action} ${what}`
}

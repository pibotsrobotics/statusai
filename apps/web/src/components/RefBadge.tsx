/**
 * Displays a human-readable entity reference like TSK-0001, RPT-0001, MTG-0001.
 * Color-coded by prefix so users can distinguish entity types at a glance.
 * Click to copy the ref ID to clipboard.
 */
import { useState } from 'react'

const PREFIX_STYLES: Record<string, { bg: string; color: string }> = {
  TSK: { bg: '#eff6ff', color: '#1d4ed8' },   // blue  — Tasks
  RPT: { bg: '#f0fdf4', color: '#15803d' },   // green — Reports
  MTG: { bg: '#faf5ff', color: '#7c3aed' },   // purple — Meetings
}

interface RefBadgeProps {
  refId: string | null | undefined
  size?: 'sm' | 'xs'
  className?: string
  /** If true, clicking the badge copies the refId to clipboard */
  copyable?: boolean
}

export function RefBadge({ refId, size = 'xs', className, copyable = false }: RefBadgeProps) {
  const [copied, setCopied] = useState(false)

  if (!refId) return null
  const prefix = refId.split('-')[0]
  const style = PREFIX_STYLES[prefix] ?? { bg: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }
  const textSize = size === 'sm' ? 'text-xs' : 'text-[10px]'

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    navigator.clipboard.writeText(refId).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  if (copyable) {
    return (
      <button
        onClick={handleCopy}
        className={`inline-flex items-center font-mono font-semibold px-1.5 py-0.5 rounded ${textSize} flex-shrink-0 transition-opacity hover:opacity-70 active:scale-95 ${className ?? ''}`}
        style={{ backgroundColor: style.bg, color: style.color, letterSpacing: '0.02em' }}
        title={copied ? 'Copied!' : `Copy ${refId}`}
      >
        {copied ? '✓ copied' : refId}
      </button>
    )
  }

  return (
    <span
      className={`inline-flex items-center font-mono font-semibold px-1.5 py-0.5 rounded ${textSize} flex-shrink-0 ${className ?? ''}`}
      style={{ backgroundColor: style.bg, color: style.color, letterSpacing: '0.02em' }}
      title={refId}
    >
      {refId}
    </span>
  )
}

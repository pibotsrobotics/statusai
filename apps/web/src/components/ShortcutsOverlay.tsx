import { useEffect, useMemo } from 'react'
import { X } from 'lucide-react'
import { BUILTIN_ACTIONS, keysToChips } from '@/lib/shortcutsConfig'
import { useShortcutBinding, useCustomShortcuts } from '@/hooks/useShortcuts'

interface ShortcutsOverlayProps {
  open: boolean
  onClose: () => void
}

// We can't call useShortcutBinding in a loop, so we render a tiny child per
// action that subscribes to its own binding. This keeps Rules of Hooks happy
// while letting the overlay live-update if the user edits a binding while it's
// open (rare, but consistent).
function BuiltinRow({ actionId, label }: { actionId: typeof BUILTIN_ACTIONS[number]['id']; label: string }) {
  const keys = useShortcutBinding(actionId)
  if (!keys) return null
  const chips = keysToChips(keys)
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{label}</span>
      <div className="flex items-center gap-1 flex-shrink-0">
        {chips.map((c, i) => c.kind === 'then' ? (
          <span key={i} className="text-xs mx-0.5" style={{ color: 'var(--text-muted)' }}>then</span>
        ) : (
          <kbd
            key={i}
            className="text-xs px-1.5 py-0.5 rounded font-mono"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}
          >
            {c.value}
          </kbd>
        ))}
      </div>
    </div>
  )
}

export function ShortcutsOverlay({ open, onClose }: ShortcutsOverlayProps) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  const customShortcuts = useCustomShortcuts()

  const groups = useMemo(() => {
    const out: Record<string, typeof BUILTIN_ACTIONS> = {}
    for (const a of BUILTIN_ACTIONS) {
      ;(out[a.group] ??= [] as any).push(a)
    }
    return out
  }, [])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}
    >
      <div
        className="relative rounded-xl shadow-2xl w-full max-w-sm mx-4 p-6 max-h-[85vh] overflow-y-auto"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Keyboard Shortcuts</h2>
          <button
            onClick={onClose}
            className="p-1 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          </button>
        </div>

        <div className="space-y-5">
          {Object.entries(groups).map(([group, actions]) => (
            <div key={group}>
              <p className="text-xs font-medium uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>{group}</p>
              <div className="space-y-1.5">
                {actions.map(a => (
                  <BuiltinRow key={a.id} actionId={a.id} label={a.label} />
                ))}
              </div>
            </div>
          ))}

          {customShortcuts.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Custom</p>
              <div className="space-y-1.5">
                {customShortcuts.map(s => {
                  const chips = keysToChips(s.keys)
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-4">
                      <span className="text-sm truncate" style={{ color: 'var(--text-secondary)' }}>{s.label}</span>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {chips.map((c, i) => c.kind === 'then' ? (
                          <span key={i} className="text-xs mx-0.5" style={{ color: 'var(--text-muted)' }}>then</span>
                        ) : (
                          <kbd
                            key={i}
                            className="text-xs px-1.5 py-0.5 rounded font-mono"
                            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)', border: '1px solid var(--border-default)' }}
                          >
                            {c.value}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Customize any of these in <span className="font-medium">Settings → Shortcuts</span>.
          </p>
        </div>
      </div>
    </div>
  )
}

// Kept for compat with any callers that might still import this. New code
// should read BUILTIN_ACTIONS directly.
export const SHORTCUTS: { group: string; items: { keys: string[]; label: string }[] }[] = []

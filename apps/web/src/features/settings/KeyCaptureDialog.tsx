import { useEffect, useState } from 'react'
import { X, AlertCircle } from 'lucide-react'
import { findConflict, keysToChips, BUILTIN_ACTIONS } from '@/lib/shortcutsConfig'

interface Props {
  /** What we're recording — used for conflict-exemption (don't flag self) */
  exceptActionId?: string
  /** Optional label to show what the recorded shortcut will trigger */
  title?: string
  onCancel: () => void
  onSave: (keys: string) => void
}

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift'])

function normalizeFromEvent(e: KeyboardEvent): string {
  const parts: string[] = []
  if (e.metaKey) parts.push('meta')
  if (e.ctrlKey && !e.metaKey) parts.push('ctrl')
  if (e.shiftKey) parts.push('shift')
  if (e.altKey) parts.push('alt')
  // Last segment: the actual key (lowercased)
  parts.push(e.key.toLowerCase())
  return parts.join('+')
}

/**
 * Captures the next key combo or 2-character sequence the user presses.
 *
 *  - Plain modifier combo (e.g. ⌘+K, ⌘+⇧+P) — recorded on the first non-
 *    modifier key press, returned immediately.
 *  - Sequence (e.g. "g then p") — first plain character starts a sequence
 *    buffer; second plain character finalizes it. The user has 1.5s between
 *    presses.
 *  - Single key (e.g. "?") — confirmed via the "Save as single key" button
 *    that appears once a printable key without modifiers is pressed.
 *  - Escape — cancel.
 */
export function KeyCaptureDialog({ exceptActionId, title, onCancel, onSave }: Props) {
  // captured holds the FINAL keys string ready to save
  const [captured, setCaptured] = useState<string>('')
  // sequenceBuf holds the first char of an in-progress sequence
  const [sequenceBuf, setSequenceBuf] = useState<string>('')
  const [singleCandidate, setSingleCandidate] = useState<string>('')

  // Subscribe to keydown while the dialog is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape always cancels (don't let it propagate to the AppLayout
      // escape handler that closes other modals)
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCancel()
        return
      }

      // Ignore lone modifier keys (we want them combined with something)
      if (MODIFIER_KEYS.has(e.key)) return

      e.preventDefault()
      e.stopPropagation()

      // If there's a modifier, that's a combo — record immediately
      if (e.metaKey || e.ctrlKey || e.altKey) {
        const keys = normalizeFromEvent(e)
        setCaptured(keys)
        setSequenceBuf('')
        setSingleCandidate('')
        return
      }

      // Plain key, no modifiers
      const ch = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase()

      // Sequence in progress — finalize
      if (sequenceBuf) {
        setCaptured(sequenceBuf + ch)
        setSequenceBuf('')
        setSingleCandidate('')
        return
      }

      // No sequence yet — start one AND offer "save as single key"
      setSequenceBuf(ch)
      setSingleCandidate(ch)
    }

    // Use capture phase so we run before AppLayout's global listener
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [sequenceBuf, onCancel])

  // Auto-reset the sequence buffer after a pause
  useEffect(() => {
    if (!sequenceBuf) return
    const t = setTimeout(() => setSequenceBuf(''), 1500)
    return () => clearTimeout(t)
  }, [sequenceBuf])

  // Decide what to display
  const displayKeys = captured || sequenceBuf || ''
  const chips = displayKeys ? keysToChips(displayKeys) : []
  const conflict = captured ? findConflict(captured, exceptActionId) : null

  const handleSave = (keys: string) => {
    onSave(keys)
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center px-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
      onClick={onCancel}
    >
      <div
        className="relative rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {title ?? 'Record shortcut'}
            </h3>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Press your shortcut. Supports modifier combos (⌘K), two-key sequences (G then P), or single keys (?).
            </p>
          </div>
          <button onClick={onCancel} className="p-1 rounded" style={{ color: 'var(--text-muted)' }}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Capture display */}
        <div
          className="rounded-lg border p-6 flex items-center justify-center gap-2 min-h-[88px]"
          style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)' }}
        >
          {chips.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              <kbd className="text-xs px-1.5 py-0.5 rounded font-mono mx-1" style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-default)' }}>Esc</kbd>
              to cancel — start pressing keys to record
            </p>
          ) : (
            chips.map((c, i) => c.kind === 'then' ? (
              <span key={i} className="text-xs" style={{ color: 'var(--text-muted)' }}>then</span>
            ) : (
              <kbd
                key={i}
                className="text-sm px-3 py-1.5 rounded font-mono border"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              >
                {c.value}
              </kbd>
            ))
          )}
        </div>

        {/* Conflict warning */}
        {conflict && (
          <div className="flex items-start gap-2 rounded-lg p-3" style={{ backgroundColor: '#fef3c7', border: '1px solid #fde68a', color: '#92400e' }}>
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-medium">Already in use</p>
              <p className="mt-0.5">
                Bound to <strong>
                  {conflict.kind === 'builtin'
                    ? conflict.action.label
                    : `“${conflict.shortcut.label}” (custom)`}
                </strong>. Saving here will steal it.
              </p>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2">
          {/* "Save as single key" — appears once a plain char is pressed and we're still in sequence mode */}
          {singleCandidate && !captured && (
            <button
              onClick={() => handleSave(singleCandidate)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              Save as single key “{singleCandidate.toUpperCase()}”
            </button>
          )}
          <button
            onClick={onCancel}
            className="px-3 py-1.5 text-xs rounded-lg"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
          >
            Cancel
          </button>
          <button
            onClick={() => handleSave(captured)}
            disabled={!captured}
            className="px-4 py-1.5 text-xs font-medium rounded-lg text-white disabled:opacity-40"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            Save
          </button>
        </div>

        {/* Helper: list of built-in keys that might shadow */}
        {!captured && (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Tip: avoid keys reserved by your browser (e.g. ⌘W to close tab) — they'll fire the browser action instead.
          </p>
        )}
      </div>
    </div>
  )
}

// Keep the linter happy — we re-export for any consumer that wants the
// list (e.g. the editor that builds the action label).
export { BUILTIN_ACTIONS }

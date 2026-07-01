import { useMemo, useState } from 'react'
import { Pencil, RotateCcw, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  BUILTIN_ACTIONS,
  BuiltinAction,
  CustomShortcut,
  isOverridden,
  resetBinding,
  setBinding,
  addCustomShortcut,
  updateCustomShortcut,
  removeCustomShortcut,
  keysToChips,
} from '@/lib/shortcutsConfig'
import { useShortcutBinding, useCustomShortcuts } from '@/hooks/useShortcuts'
import { KeyCaptureDialog } from './KeyCaptureDialog'

// ── Reusable chip strip ──────────────────────────────────────────────────
function KeyChips({ keys }: { keys: string }) {
  const chips = keysToChips(keys)
  return (
    <div className="flex items-center gap-1 flex-shrink-0">
      {chips.map((c, i) => c.kind === 'then' ? (
        <span key={i} className="text-xs mx-0.5" style={{ color: 'var(--text-muted)' }}>then</span>
      ) : (
        <kbd
          key={i}
          className="text-xs px-2 py-1 rounded font-mono border"
          style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)', color: 'var(--text-primary)', minWidth: '1.75rem', textAlign: 'center', display: 'inline-block' }}
        >
          {c.value}
        </kbd>
      ))}
    </div>
  )
}

// ── Row for a built-in action ────────────────────────────────────────────
function BuiltinRow({ action, isLast, onEdit }: { action: BuiltinAction; isLast: boolean; onEdit: () => void }) {
  const keys = useShortcutBinding(action.id)
  const overridden = isOverridden(action.id)

  return (
    <div
      className="flex items-center justify-between px-4 py-3 gap-3"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', borderBottom: isLast ? 'none' : '1px solid var(--border-default)' }}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{action.label}</p>
        {overridden && (
          <p className="text-[10px] mt-0.5 uppercase tracking-wide" style={{ color: '#92400e' }}>Customized</p>
        )}
      </div>
      <KeyChips keys={keys} />
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onEdit}
          className="p-1.5 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          title="Change shortcut"
        >
          <Pencil className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
        </button>
        {overridden && (
          <button
            onClick={() => {
              resetBinding(action.id)
              toast.success('Reset to default')
            }}
            className="p-1.5 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Reset to default"
          >
            <RotateCcw className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
          </button>
        )}
      </div>
    </div>
  )
}

// ── Row for a custom shortcut ────────────────────────────────────────────
function CustomRow({ shortcut, isLast, onEdit }: { shortcut: CustomShortcut; isLast: boolean; onEdit: () => void }) {
  return (
    <div
      className="flex items-center justify-between px-4 py-3 gap-3"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', borderBottom: isLast ? 'none' : '1px solid var(--border-default)' }}
    >
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{shortcut.label}</p>
        <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>→ {shortcut.target}</p>
      </div>
      <KeyChips keys={shortcut.keys} />
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onEdit}
          className="p-1.5 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          title="Edit shortcut"
        >
          <Pencil className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
        </button>
        <button
          onClick={() => {
            if (confirm(`Delete shortcut “${shortcut.label}”?`)) {
              removeCustomShortcut(shortcut.id)
              toast.success('Shortcut removed')
            }
          }}
          className="p-1.5 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          title="Delete"
        >
          <Trash2 className="w-3.5 h-3.5" style={{ color: '#dc2626' }} />
        </button>
      </div>
    </div>
  )
}

// ── Custom shortcut form dialog (label + target + keys) ──────────────────
interface CustomDialogProps {
  initial: { label: string; target: string; keys: string }
  onCancel: () => void
  onSave: (v: { label: string; target: string; keys: string }) => void
  title: string
}

function CustomShortcutDialog({ initial, onCancel, onSave, title }: CustomDialogProps) {
  const [label, setLabel] = useState(initial.label)
  const [target, setTarget] = useState(initial.target)
  const [keys, setKeys] = useState(initial.keys)
  const [capturing, setCapturing] = useState(false)

  const canSave = label.trim().length > 0 && target.trim().length > 0 && keys.length > 0

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center px-4"
        style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        onClick={onCancel}
      >
        <div
          className="relative rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
          onClick={e => e.stopPropagation()}
        >
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h3>

          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--text-secondary)' }}>Label</label>
            <input
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="Go to weekly review"
              className="w-full text-sm rounded-md border px-3 py-2 outline-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--text-secondary)' }}>Page URL</label>
            <input
              value={target}
              onChange={e => setTarget(e.target.value)}
              placeholder="/calendar/inbox"
              className="w-full text-sm rounded-md border px-3 py-2 outline-none font-mono"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Any path inside the app (starts with /). Pressing the shortcut navigates here.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--text-secondary)' }}>Shortcut</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-md border px-3 py-2 flex items-center min-h-[36px]" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)' }}>
                {keys ? <KeyChips keys={keys} /> : <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Not set</span>}
              </div>
              <button
                onClick={() => setCapturing(true)}
                className="px-3 py-2 text-xs font-medium rounded-md border"
                style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              >
                Record
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button onClick={onCancel} className="px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}>Cancel</button>
            <button
              onClick={() => onSave({ label: label.trim(), target: target.trim(), keys })}
              disabled={!canSave}
              className="px-4 py-1.5 text-xs font-medium rounded-lg disabled:opacity-40"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
            >
              Save
            </button>
          </div>
        </div>
      </div>

      {capturing && (
        <KeyCaptureDialog
          title="Record shortcut"
          onCancel={() => setCapturing(false)}
          onSave={(captured) => {
            setKeys(captured)
            setCapturing(false)
          }}
        />
      )}
    </>
  )
}

// ── Main editor ──────────────────────────────────────────────────────────
export function ShortcutsEditor() {
  const customShortcuts = useCustomShortcuts()
  const [editingBuiltin, setEditingBuiltin] = useState<BuiltinAction | null>(null)
  const [creatingCustom, setCreatingCustom] = useState(false)
  const [editingCustom, setEditingCustom] = useState<CustomShortcut | null>(null)

  // Group built-ins
  const grouped = useMemo(() => {
    const out: Record<string, BuiltinAction[]> = {}
    for (const a of BUILTIN_ACTIONS) {
      ;(out[a.group] ??= []).push(a)
    }
    return out
  }, [])

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Click <Pencil className="w-3 h-3 inline" /> next to any shortcut to rebind it. Add custom shortcuts that
          jump to any page in the app. Shortcuts are disabled when focus is inside a text field.
        </p>
      </div>

      {/* Built-in groups */}
      {Object.entries(grouped).map(([group, actions]) => (
        <section key={group} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>{group}</h2>
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
            {actions.map((action, idx) => (
              <BuiltinRow
                key={action.id}
                action={action}
                isLast={idx === actions.length - 1}
                onEdit={() => setEditingBuiltin(action)}
              />
            ))}
          </div>
        </section>
      ))}

      {/* Custom shortcuts */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Custom Shortcuts</h2>
          <button
            onClick={() => setCreatingCustom(true)}
            className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md border"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <Plus className="w-3 h-3" />
            Add custom shortcut
          </button>
        </div>
        {customShortcuts.length === 0 ? (
          <div
            className="rounded-xl border px-4 py-6 text-center"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
          >
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              No custom shortcuts yet. Add one to jump to any page in the app with a keystroke.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
            {customShortcuts.map((s, idx) => (
              <CustomRow
                key={s.id}
                shortcut={s}
                isLast={idx === customShortcuts.length - 1}
                onEdit={() => setEditingCustom(s)}
              />
            ))}
          </div>
        )}
      </section>

      <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        <p className="text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>Quick Reference</p>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Press <kbd className="text-xs px-1.5 py-0.5 rounded font-mono border mx-1" style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)' }}>?</kbd>
          anywhere to open the shortcuts cheatsheet.
        </p>
      </div>

      {/* Capture dialog for built-in rebind */}
      {editingBuiltin && (
        <KeyCaptureDialog
          exceptActionId={editingBuiltin.id}
          title={`Rebind: ${editingBuiltin.label}`}
          onCancel={() => setEditingBuiltin(null)}
          onSave={(keys) => {
            setBinding(editingBuiltin.id, keys)
            setEditingBuiltin(null)
            toast.success(`Shortcut updated — ${editingBuiltin.label}`)
          }}
        />
      )}

      {/* Create custom */}
      {creatingCustom && (
        <CustomShortcutDialog
          title="New custom shortcut"
          initial={{ label: '', target: '', keys: '' }}
          onCancel={() => setCreatingCustom(false)}
          onSave={(v) => {
            addCustomShortcut(v)
            setCreatingCustom(false)
            toast.success(`Shortcut added — ${v.label}`)
          }}
        />
      )}

      {/* Edit custom */}
      {editingCustom && (
        <CustomShortcutDialog
          title="Edit custom shortcut"
          initial={{ label: editingCustom.label, target: editingCustom.target, keys: editingCustom.keys }}
          onCancel={() => setEditingCustom(null)}
          onSave={(v) => {
            updateCustomShortcut(editingCustom.id, v)
            setEditingCustom(null)
            toast.success('Shortcut updated')
          }}
        />
      )}
    </div>
  )
}

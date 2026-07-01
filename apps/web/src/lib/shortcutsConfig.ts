/**
 * Shortcut configuration layer.
 *
 * The app has two kinds of keyboard shortcuts:
 *
 *   1. Built-in actions  — hardcoded behaviours (open palette, navigate to
 *      tasks, etc.). Their default keys live here, and users can override
 *      any of them via the Settings → Shortcuts tab. Overrides persist in
 *      localStorage.
 *
 *   2. Custom shortcuts  — user-defined entries that navigate to a path of
 *      their choice. Useful for jumping to bespoke pages, deep-link views,
 *      or any URL the built-ins don't cover.
 *
 * All consumers should read bindings through the hooks in `useShortcuts.ts`
 * rather than reaching into localStorage directly — the hooks re-render on
 * change, which is essential because `useShortcut(keys, handler)` re-registers
 * the global listener whenever `keys` changes.
 */

// Stable IDs — used as keys for override storage. Never renamed; if a key
// changes meaning, mint a new ID and migrate.
export type BuiltinActionId =
  | 'palette.open.meta'
  | 'palette.open.ctrl'
  | 'quickCreate.launcher'
  | 'quickAdd.fab'
  | 'task.newFullForm'
  | 'shortcuts.show'
  | 'nav.dashboard'
  | 'nav.projects'
  | 'nav.tasks'
  | 'nav.clients'
  | 'nav.reports'
  | 'nav.meetings'
  | 'nav.calendar'
  | 'nav.calendarInbox'
  | 'nav.clientRequests'
  | 'nav.archived'
  | 'nav.recentlyDeleted'
  | 'nav.settings'

export interface BuiltinAction {
  id: BuiltinActionId
  group: string
  label: string
  defaultKeys: string  // see useShortcut.ts normalizeKey() for the grammar
  // Type discriminates how the binding is consumed at the call site.
  // Currently 'navigation' actions all navigate to `target`; 'function'
  // actions are wired by hand in AppLayout.
  type: 'navigation' | 'function'
  target?: string  // only set for type === 'navigation'
}

export const BUILTIN_ACTIONS: BuiltinAction[] = [
  // Search / palette
  { id: 'palette.open.meta',  group: 'Actions',     label: 'Open command palette',         defaultKeys: 'meta+k',  type: 'function' },
  { id: 'palette.open.ctrl',  group: 'Actions',     label: 'Open command palette (Ctrl)',  defaultKeys: 'ctrl+k',  type: 'function' },
  // '?' on US layouts is Shift+/, so we must register the normalized form
  // (shift+/) — registering '?' literally never matches because the keydown
  // event always carries shiftKey: true.
  { id: 'shortcuts.show',     group: 'Actions',     label: 'Show shortcuts reference',     defaultKeys: 'shift+/', type: 'function' },

  // Quick-create
  { id: 'quickCreate.launcher', group: 'Quick Create', label: 'Open quick-create launcher', defaultKeys: 'meta+=', type: 'function' },
  { id: 'quickAdd.fab',         group: 'Quick Create', label: 'Quick-add task (FAB)',        defaultKeys: 'c',      type: 'function' },
  { id: 'task.newFullForm',     group: 'Quick Create', label: 'New task full-page form',     defaultKeys: 'meta+n', type: 'function' },

  // Navigation — every page that has a sidebar item
  { id: 'nav.dashboard',        group: 'Navigation',  label: 'Go to Dashboard',         defaultKeys: 'gd',  type: 'navigation', target: '/' },
  { id: 'nav.projects',         group: 'Navigation',  label: 'Go to Projects',          defaultKeys: 'gp',  type: 'navigation', target: '/projects' },
  { id: 'nav.tasks',            group: 'Navigation',  label: 'Go to Tasks',             defaultKeys: 'gt',  type: 'navigation', target: '/tasks' },
  { id: 'nav.meetings',         group: 'Navigation',  label: 'Go to Meetings',          defaultKeys: 'gm',  type: 'navigation', target: '/meetings' },
  { id: 'nav.calendar',         group: 'Navigation',  label: 'Go to Calendar',          defaultKeys: 'gl',  type: 'navigation', target: '/calendar' },
  { id: 'nav.calendarInbox',    group: 'Navigation',  label: 'Go to Calendar Inbox',    defaultKeys: 'gi',  type: 'navigation', target: '/calendar/inbox' },
  { id: 'nav.clients',          group: 'Navigation',  label: 'Go to Clients',           defaultKeys: 'gc',  type: 'navigation', target: '/clients' },
  { id: 'nav.clientRequests',   group: 'Navigation',  label: 'Go to Client Requests',   defaultKeys: 'gq',  type: 'navigation', target: '/client-requests' },
  { id: 'nav.reports',          group: 'Navigation',  label: 'Go to Reports',           defaultKeys: 'gr',  type: 'navigation', target: '/reports' },
  { id: 'nav.archived',         group: 'Navigation',  label: 'Go to Archived',          defaultKeys: 'ga',  type: 'navigation', target: '/archived' },
  { id: 'nav.recentlyDeleted',  group: 'Navigation',  label: 'Go to Recently Deleted',  defaultKeys: 'g/',  type: 'navigation', target: '/recently-deleted' },
  { id: 'nav.settings',         group: 'Navigation',  label: 'Go to Settings',          defaultKeys: 'gs',  type: 'navigation', target: '/settings' },
]

export interface CustomShortcut {
  id: string          // 'custom.<random>'
  label: string
  keys: string
  target: string      // URL path
}

// ── localStorage keys ─────────────────────────────────────────────────────
const OVERRIDES_KEY = 'machine:shortcuts:overrides'
const CUSTOM_KEY    = 'machine:shortcuts:custom'

// ── Change notification ───────────────────────────────────────────────────
// We use a CustomEvent on `window` so hooks in any component can subscribe
// to changes without prop drilling.
const CHANGE_EVENT = 'shortcuts:changed'

function fireChange() {
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function subscribeToShortcutChanges(handler: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, handler)
  // Also listen for cross-tab changes
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler)
    window.removeEventListener('storage', handler)
  }
}

// ── Built-in overrides ────────────────────────────────────────────────────

function readOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function writeOverrides(map: Record<string, string>) {
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(map))
  fireChange()
}

export function getBinding(id: BuiltinActionId): string {
  const overrides = readOverrides()
  if (id in overrides) return overrides[id]
  const def = BUILTIN_ACTIONS.find(a => a.id === id)
  return def?.defaultKeys ?? ''
}

export function setBinding(id: BuiltinActionId, keys: string) {
  const overrides = readOverrides()
  overrides[id] = keys
  writeOverrides(overrides)
}

export function resetBinding(id: BuiltinActionId) {
  const overrides = readOverrides()
  delete overrides[id]
  writeOverrides(overrides)
}

export function isOverridden(id: BuiltinActionId): boolean {
  const overrides = readOverrides()
  return id in overrides
}

// ── Custom shortcuts ──────────────────────────────────────────────────────

export function getCustomShortcuts(): CustomShortcut[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY)
    return raw ? (JSON.parse(raw) as CustomShortcut[]) : []
  } catch {
    return []
  }
}

function writeCustomShortcuts(list: CustomShortcut[]) {
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(list))
  fireChange()
}

function nextCustomId(): string {
  return 'custom.' + Math.random().toString(36).slice(2, 10)
}

export function addCustomShortcut(input: { label: string; keys: string; target: string }): CustomShortcut {
  const list = getCustomShortcuts()
  const created: CustomShortcut = { id: nextCustomId(), ...input }
  list.push(created)
  writeCustomShortcuts(list)
  return created
}

export function updateCustomShortcut(id: string, patch: Partial<Pick<CustomShortcut, 'label' | 'keys' | 'target'>>) {
  const list = getCustomShortcuts().map(s => s.id === id ? { ...s, ...patch } : s)
  writeCustomShortcuts(list)
}

export function removeCustomShortcut(id: string) {
  writeCustomShortcuts(getCustomShortcuts().filter(s => s.id !== id))
}

// ── Conflict detection ────────────────────────────────────────────────────
// Used by the editor UI to warn the user before they save a binding that
// would clash with another action.
export function findConflict(keys: string, exceptActionId?: string): { kind: 'builtin'; action: BuiltinAction } | { kind: 'custom'; shortcut: CustomShortcut } | null {
  // Check built-ins (using their current effective binding, not default)
  for (const action of BUILTIN_ACTIONS) {
    if (action.id === exceptActionId) continue
    if (getBinding(action.id) === keys) return { kind: 'builtin', action }
  }
  // Check custom
  for (const s of getCustomShortcuts()) {
    if (s.id === exceptActionId) continue
    if (s.keys === keys) return { kind: 'custom', shortcut: s }
  }
  return null
}

// ── Display helpers ───────────────────────────────────────────────────────
// Turn an internal key string ("meta+k", "gp", "g/") into chips for display.
// We split sequences (no '+', length > 1) into individual letter chips so
// "gp" renders as [G] [P] instead of one chip "gp".

export interface KeyChip { kind: 'key' | 'then'; value: string }

const SYMBOL_MAP: Record<string, string> = {
  meta: '⌘',
  ctrl: 'Ctrl',
  shift: '⇧',
  alt: '⌥',
  escape: 'Esc',
  enter: '↵',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  '=': '=',
}

function prettify(part: string): string {
  return SYMBOL_MAP[part] ?? part.toUpperCase()
}

export function keysToChips(keys: string): KeyChip[] {
  if (!keys) return []
  // Modifier combo
  if (keys.includes('+')) {
    return keys.split('+').map(p => ({ kind: 'key' as const, value: prettify(p) }))
  }
  // Sequence: each char becomes a chip with "then" between
  if (keys.length > 1) {
    const chips: KeyChip[] = []
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) chips.push({ kind: 'then', value: 'then' })
      chips.push({ kind: 'key', value: prettify(keys[i]) })
    }
    return chips
  }
  // Single key
  return [{ kind: 'key', value: prettify(keys) }]
}

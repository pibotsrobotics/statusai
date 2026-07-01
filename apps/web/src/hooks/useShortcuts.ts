import { useEffect, useState } from 'react'
import {
  BuiltinActionId,
  CustomShortcut,
  getBinding,
  getCustomShortcuts,
  subscribeToShortcutChanges,
} from '@/lib/shortcutsConfig'

/**
 * Returns the currently-bound key string for a built-in action, re-rendering
 * whenever the user changes the binding from the Settings UI.
 *
 * Use as:
 *   const keys = useShortcutBinding('nav.projects')
 *   useShortcut(keys, () => navigate('/projects'))
 *
 * Because `useShortcut` re-registers when `keys` changes, swapping a binding
 * from the editor takes effect instantly without a reload.
 */
export function useShortcutBinding(id: BuiltinActionId): string {
  const [keys, setKeys] = useState(() => getBinding(id))
  useEffect(() => {
    return subscribeToShortcutChanges(() => setKeys(getBinding(id)))
  }, [id])
  return keys
}

/**
 * Returns the list of user-defined custom shortcuts. Like the hook above,
 * it re-renders when the list changes so AppLayout can register/unregister
 * shortcuts live.
 */
export function useCustomShortcuts(): CustomShortcut[] {
  const [list, setList] = useState<CustomShortcut[]>(() => getCustomShortcuts())
  useEffect(() => {
    return subscribeToShortcutChanges(() => setList(getCustomShortcuts()))
  }, [])
  return list
}

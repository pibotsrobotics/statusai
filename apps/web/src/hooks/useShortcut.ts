import { useEffect, useRef } from 'react'

type ShortcutHandler = (e: KeyboardEvent) => void

const registry = new Map<string, ShortcutHandler>()
let sequenceBuffer = ''
let sequenceTimeout: ReturnType<typeof setTimeout> | null = null

function isInInput(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.getAttribute('contenteditable') === 'true'
}

function normalizeKey(e: KeyboardEvent): string {
  const parts: string[] = []
  if (e.metaKey) parts.push('meta')
  if (e.ctrlKey && !e.metaKey) parts.push('ctrl')
  if (e.shiftKey) parts.push('shift')
  if (e.altKey) parts.push('alt')
  parts.push(e.key.toLowerCase())
  return parts.join('+')
}

function clearSequence() {
  sequenceBuffer = ''
  if (sequenceTimeout) { clearTimeout(sequenceTimeout); sequenceTimeout = null }
}

// Returns true if `buf` is a prefix of any registered multi-char sequence key
function isSequencePrefix(buf: string): boolean {
  for (const key of registry.keys()) {
    // Sequence keys are multi-char with no '+' (not modifier combos)
    if (key.length > 1 && !key.includes('+') && key.startsWith(buf)) return true
  }
  return false
}

// Global listener — set up once
let globalListenerAttached = false
function ensureGlobalListener() {
  if (globalListenerAttached) return
  globalListenerAttached = true

  document.addEventListener('keydown', (e) => {
    const inInput = isInInput(document.activeElement)
    const hasModifier = e.metaKey || e.ctrlKey || e.altKey
    const key = normalizeKey(e)

    // Escape: always fires (even in inputs), and always resets sequence
    if (key === 'escape') {
      clearSequence()
      registry.get('escape')?.(e)
      return
    }

    // Modifier shortcuts (meta/ctrl/alt): work even inside inputs
    if (hasModifier) {
      if (registry.has(key)) {
        e.preventDefault()
        registry.get(key)!(e)
      }
      // Modifier keys don't contribute to sequences
      clearSequence()
      return
    }

    // Single/sequence shortcuts: blocked inside inputs
    if (inInput) {
      clearSequence()
      return
    }

    // Check single key first
    if (registry.has(key)) {
      e.preventDefault()
      clearSequence()
      registry.get(key)!(e)
      return
    }

    // ── Sequence logic ──────────────────────────────────────────────────────
    // Only accumulate printable single characters (no arrows, F-keys, etc.)
    const ch = e.key.length === 1 ? e.key.toLowerCase() : null
    if (!ch) {
      // Non-printable key (arrow, backspace, etc.) — reset sequence
      clearSequence()
      return
    }

    const candidate = sequenceBuffer + ch

    if (registry.has(candidate)) {
      // Exact sequence match
      e.preventDefault()
      registry.get(candidate)!(e)
      clearSequence()
      return
    }

    if (isSequencePrefix(candidate)) {
      // Partial match — keep building
      sequenceBuffer = candidate
      if (sequenceTimeout) clearTimeout(sequenceTimeout)
      sequenceTimeout = setTimeout(clearSequence, 1000)
    } else {
      // Dead end — reset and try treating ch as start of a new sequence
      sequenceBuffer = ''
      if (isSequencePrefix(ch)) {
        sequenceBuffer = ch
        if (sequenceTimeout) clearTimeout(sequenceTimeout)
        sequenceTimeout = setTimeout(clearSequence, 1000)
      }
    }
  })
}

export function useShortcut(keys: string, handler: ShortcutHandler) {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    ensureGlobalListener()
    if (!keys) return
    const wrappedHandler: ShortcutHandler = (e) => handlerRef.current(e)
    registry.set(keys, wrappedHandler)
    return () => { registry.delete(keys) }
  }, [keys])
}

/**
 * Imperative register/unregister for shortcuts whose list is dynamic at
 * runtime (custom shortcuts the user adds via Settings). Calling useShortcut()
 * inside a loop would violate the Rules of Hooks; this pair lets the caller
 * manage the lifecycle from a single useEffect.
 */
export function registerShortcut(keys: string, handler: ShortcutHandler): () => void {
  ensureGlobalListener()
  if (!keys) return () => {}
  registry.set(keys, handler)
  return () => {
    // Only delete if the slot still holds OUR handler (avoid clobbering a
    // newer registration on the same key, which can happen during edits).
    if (registry.get(keys) === handler) registry.delete(keys)
  }
}

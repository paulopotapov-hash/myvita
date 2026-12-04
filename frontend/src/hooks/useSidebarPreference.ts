import { useCallback, useState } from 'react'

const PREFIX = 'myvita.hyperspace.sidebar.'

function read(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === 'collapsed'
  } catch {
    return false // private mode or blocked storage: default to expanded
  }
}

/**
 * Collapsed/expanded sidebar, remembered per account on this device. Only the
 * layout choice is stored, never clinical or identifying content.
 */
export function useSidebarPreference(userId: string): [boolean, () => void] {
  const key = `${PREFIX}${userId}`
  const [state, setState] = useState(() => ({ key, collapsed: read(key) }))
  // A different account on the same device starts from its own preference.
  const collapsed = state.key === key ? state.collapsed : read(key)

  const toggle = useCallback(() => {
    const next = !collapsed
    setState({ key, collapsed: next })
    try {
      if (next) window.localStorage.setItem(key, 'collapsed')
      else window.localStorage.removeItem(key)
    } catch {
      // Not persisted; the choice still applies to this session.
    }
  }, [collapsed, key])

  return [collapsed, toggle]
}

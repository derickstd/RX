import { useCallback, useState } from 'react'
import { initial, type State } from './wallet'
// Demo store in the browser so everything runs on localhost. Production uses Supabase (see supabase/schema.sql).
const KEY = 'rx-demo-state'
const load = (): State => {
  try {
    const r = localStorage.getItem(KEY)
    if (r) {
      const state = JSON.parse(r) as State
      return { ...state, users: state.users.map(user => ({ ...user, walletAddress: user.walletAddress || `RX-DEMO-${user.id.toUpperCase()}` })) }
    }
  } catch { /* blocked */ }
  return initial()
}
export function useStore() {
  const [state, set] = useState<State>(load)
  const update = useCallback((fn: (s: State) => State) => {
    set(prev => { const next = fn(prev); try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* blocked */ } return next })
  }, [])
  return { state, update }
}

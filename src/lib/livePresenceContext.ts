import { createContext, useContext } from 'react'

export type PresenceState = {
  count: number | null
  change: number | null
  connection: 'connecting' | 'live' | 'offline' | 'demo'
}

export const initialPresenceState: PresenceState = {
  count: null,
  change: null,
  connection: 'demo',
}

export const LivePresenceContext = createContext<PresenceState>(initialPresenceState)
export const useLivePresence = () => useContext(LivePresenceContext)

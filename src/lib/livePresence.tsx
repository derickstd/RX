import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LivePresenceContext, initialPresenceState, type PresenceState } from './livePresenceContext'
import { supabase } from './supabase'

function getPresenceKey() {
  const keyName = 'rx-live-presence-key'
  try {
    let key = sessionStorage.getItem(keyName)
    if (!key) {
      key = crypto.randomUUID()
      sessionStorage.setItem(keyName, key)
    }
    return key
  } catch {
    return crypto.randomUUID()
  }
}

export function LivePresenceProvider({ children }: { children: ReactNode }) {
  const [presence, setPresence] = useState<PresenceState>(() => ({
    ...initialPresenceState,
    connection: supabase ? 'connecting' : 'demo',
  }))
  const previousCount = useRef<number | null>(null)

  useEffect(() => {
    const client = supabase
    if (!client) return
    const channel = client.channel('rx-live-users', { config: { presence: { key: getPresenceKey() } } })
    channel.on('presence', { event: 'sync' }, () => {
      const count = Object.keys(channel.presenceState()).length
      const change = previousCount.current === null ? null : count - previousCount.current
      previousCount.current = count
      setPresence(current => ({ count, change, connection: current.connection }))
    })
    channel.subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        setPresence(current => ({ ...current, connection: 'live' }))
        const result = await channel.track({ active_since: new Date().toISOString() })
        if (result !== 'ok') setPresence(current => ({ ...current, connection: 'offline' }))
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setPresence(current => ({ ...current, connection: 'offline' }))
      }
    })

    return () => { void client.removeChannel(channel) }
  }, [])

  return <LivePresenceContext.Provider value={presence}>{children}</LivePresenceContext.Provider>
}

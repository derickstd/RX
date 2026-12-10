import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'

export type WS = { owner: string; owner_name: string | null; role_name: string; permissions: string[] }
type Ctx = { workspaces: WS[]; ownerId: string | null; active: WS | null; setOwnerId: (id: string | null) => void; can: (section: string) => boolean; reload: () => Promise<void> }
const WorkspaceCtx = createContext<Ctx>({ workspaces: [], ownerId: null, active: null, setOwnerId: () => {}, can: () => true, reload: async () => {} })
export const useWorkspace = () => useContext(WorkspaceCtx)

// ownerId = whose business data I am working in. null means my own business.
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [workspaces, setWorkspaces] = useState<WS[]>([])
  const [ownerId, setOwner] = useState<string | null>(() => { try { return localStorage.getItem('rx-ws') } catch { return null } })

  const reload = useCallback(async () => {
    if (!supabase || !session) { setWorkspaces([]); return }
    const { data } = await supabase.rpc('my_workspaces')
    setWorkspaces((data ?? []) as WS[])
  }, [session])
  useEffect(() => { reload() }, [reload])

  const setOwnerId = (id: string | null) => { setOwner(id); try { id ? localStorage.setItem('rx-ws', id) : localStorage.removeItem('rx-ws') } catch { /* blocked */ } }
  const active = workspaces.find(w => w.owner === ownerId) ?? null
  const can = (section: string) => !active || active.permissions.includes(section)
  return <WorkspaceCtx.Provider value={{ workspaces, ownerId: active ? ownerId : null, active, setOwnerId, can, reload }}>{children}</WorkspaceCtx.Provider>
}

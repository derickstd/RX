import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'

type Val = string | number | boolean | null | string[]
export type Row = { id: string | number } & Record<string, Val>

// Generic saved list: Supabase table when signed in, browser storage in demo mode.
export function useTable<T extends Row>(table: string) {
  const { session } = useAuth()
  const live = !!supabase && !!session
  const key = 'rx-' + table
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (live) {
      const { data, error } = await supabase!.from(table).select('*').order('id', { ascending: false })
      if (error) throw new Error(error.message)
      setRows(data as unknown as T[])
    } else {
      try { setRows(JSON.parse(localStorage.getItem(key) || '[]')) } catch { setRows([]) }
    }
    setLoading(false)
  }, [live, table, key])
  useEffect(() => { load().catch(() => setLoading(false)) }, [load])

  const save = (next: T[]) => { setRows(next); try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* blocked */ } }
  const add = async (row: Omit<T, 'id'>): Promise<T> => {
    if (live) {
      const { data, error } = await supabase!.from(table).insert(row as never).select().single()
      if (error) throw new Error(error.message)
      setRows(r => [data as unknown as T, ...r]); return data as unknown as T
    }
    const made = { ...row, id: Date.now().toString(36) } as T
    save([made, ...rows]); return made
  }
  const remove = async (id: string | number) => {
    if (live) { const { error } = await supabase!.from(table).delete().eq('id', id); if (error) throw new Error(error.message); setRows(r => r.filter(x => x.id !== id)) }
    else save(rows.filter(x => x.id !== id))
  }
  const update = async (id: string | number, patch: Partial<T>) => {
    if (live) { const { error } = await supabase!.from(table).update(patch as never).eq('id', id); if (error) throw new Error(error.message); setRows(r => r.map(x => x.id === id ? { ...x, ...patch } : x)) }
    else save(rows.map(x => x.id === id ? { ...x, ...patch } : x))
  }
  return { rows, loading, add, remove, update, live, reload: load }
}

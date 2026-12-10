import { useCallback, useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { supabase } from '../lib/supabase'

type N = { id: number; title: string; body: string | null; read: boolean; created_at: string }
export default function Notifications() {
  const [items, setItems] = useState<N[]>([]); const [notices, setNotices] = useState<string[]>([])
  const load = useCallback(async () => {
    if (!supabase) return
    const [n, a] = await Promise.all([
      supabase.from('notifications').select('id,title,body,read,created_at').order('created_at', { ascending: false }).limit(15),
      supabase.from('notices').select('text').order('created_at', { ascending: false }).limit(3),
    ])
    setItems((n.data ?? []) as N[]); setNotices((a.data ?? []).map(x => x.text))
  }, [])
  useEffect(() => { load() }, [load])
  if (!supabase || (items.length === 0 && notices.length === 0)) return null
  const unread = items.filter(i => !i.read).length
  const markAll = async () => { await supabase!.from('notifications').update({ read: true }).eq('read', false); load() }
  return (
    <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-mist">
      <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><Bell size={16} />Notifications{unread > 0 && <span className="rounded-full bg-sun px-2 text-xs">{unread}</span>}</h2>
        {unread > 0 && <button onClick={markAll} className="text-sm text-lake underline">Mark all read</button>}</div>
      {notices.map((t, i) => <p key={i} className="mt-2 rounded-lg bg-mist p-2 text-sm">{t}</p>)}
      {items.map(i => <p key={i.id} className={`mt-2 rounded-lg p-2 text-sm ${i.read ? '' : 'bg-sun/30'}`}><strong>{i.title}</strong><br />{i.body}</p>)}
    </div>
  )
}

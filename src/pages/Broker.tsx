import { useState } from 'react'
import { toast } from 'sonner'
import { useTable, type Row } from '../lib/useTable'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

type App = Row & { user_id: string; documents: string[]; status: string }
export default function Broker() {
  const { session } = useAuth()
  const apps = useTable<App>('broker_applications')
  const mine = apps.rows.filter(a => a.user_id === session?.user.id)
  const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false)
  if (!supabase) return <p className="p-8">Broker applications need Supabase connected.</p>
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const paths: string[] = []
      for (const f of files) {
        const path = `${session!.user.id}/${Date.now()}-${f.name.replace(/[^\w.-]/g, '_')}`
        const { error } = await supabase!.storage.from('broker-docs').upload(path, f)
        if (error) throw new Error(error.message); paths.push(path)
      }
      await apps.add({ documents: paths, status: 'pending' } as Omit<App, 'id'>)
      toast.success('Application sent for review'); setFiles([])
    } catch (err) { toast.error((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Broker application</h1>
      <p className="mt-1 text-ink/60">Attach your national ID and any licence or registration. Rx management reviews them before you can operate as a broker.</p>
      {mine.map(a => <p key={a.id} className="mt-3 rounded-xl bg-white p-3 ring-1 ring-mist">Application {a.id}: <strong>{a.status}</strong></p>)}
      <form onSubmit={submit} className="mt-4 grid gap-3">
        <input className="w-full rounded-xl border border-mist bg-white px-4 py-3" type="file" multiple required accept="image/*,application/pdf" onChange={e => setFiles(Array.from(e.target.files ?? []).slice(0, 4))} />
        <button disabled={busy} className="rounded-xl bg-lake py-3 font-semibold text-white disabled:opacity-60">{busy ? 'Uploading…' : 'Submit application'}</button>
      </form>
    </div>
  )
}

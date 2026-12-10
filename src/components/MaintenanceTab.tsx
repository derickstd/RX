import { useState } from 'react'
import { toast } from 'sonner'
import { useTable, type Row } from '../lib/useTable'
import { ugx } from '../lib/data'

type Job = Row & { property_id: string | number | null; unit: string; title: string; status: string; cost: number }
type Exp = Row & { property_id: string | number | null; category: string; amount: number; note: string; spent_on: string }
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'
const label: Record<string, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }

export default function MaintenanceTab({ properties }: { properties: Row[] }) {
  const jobs = useTable<Job>('maintenance'), ex = useTable<Exp>('expenses')
  const [f, setF] = useState({ property_id: '', unit: '', title: '' }); const [cost, setCost] = useState<Record<string, string>>({})
  const go = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) } }
  const pName = (id: string | number | null) => properties.find(p => String(p.id) === String(id))?.name as string | undefined
  // Finishing a job with a cost also records it as an expense, so reports stay correct.
  const finish = (j: Job) => go(async () => {
    const c = Number(cost[String(j.id)]) || 0
    await jobs.update(j.id, { status: 'done', cost: c })
    if (c > 0) await ex.add({ property_id: j.property_id, category: 'Repairs', amount: c, note: j.title, spent_on: new Date().toISOString().slice(0, 10) })
  }, 'Job completed')
  return (
    <div className="mt-4 grid gap-4">
      <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => { await jobs.add({ ...f, property_id: f.property_id || null, status: 'open', cost: 0 }); setF({ ...f, unit: '', title: '' }) }, 'Request logged') }}>
        <h2 className="font-semibold">Log a maintenance request</h2>
        <select className={input} value={f.property_id} onChange={e => setF({ ...f, property_id: e.target.value })}><option value="">Choose property</option>{properties.map(p => <option key={p.id} value={p.id}>{p.name as string}</option>)}</select>
        <input className={input} placeholder="Unit, e.g. A3" value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} />
        <input className={input} required placeholder="What needs fixing?" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <button className="rounded-xl bg-lake py-3 font-semibold text-white">Log request</button>
      </form>
      {jobs.rows.length === 0 && <p className="text-sm text-ink/60">No maintenance requests yet.</p>}
      {jobs.rows.map(j => (
        <div key={j.id} className="rounded-xl bg-white p-3 text-sm ring-1 ring-mist">
          <p><strong>{j.title}</strong> · {pName(j.property_id) ?? ''} {j.unit}</p>
          <p className={j.status === 'done' ? 'text-leaf' : 'text-ink/60'}>{label[j.status] ?? j.status}{j.status === 'done' && j.cost > 0 && ` · cost ${ugx(j.cost)}`}</p>
          {j.status !== 'done' && <div className="mt-2 flex gap-2">
            {j.status === 'open' && <button onClick={() => go(() => jobs.update(j.id, { status: 'in_progress' }), 'Started')} className="rounded-lg bg-mist px-3 py-2">Start</button>}
            <input className="w-28 rounded-lg border border-mist px-2" inputMode="numeric" placeholder="Cost UGX" value={cost[String(j.id)] ?? ''} onChange={e => setCost({ ...cost, [String(j.id)]: e.target.value })} />
            <button onClick={() => finish(j)} className="rounded-lg bg-leaf px-3 py-2 text-white">Mark done</button></div>}
        </div>))}
    </div>
  )
}

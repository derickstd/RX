import { useState } from 'react'
import { toast } from 'sonner'
import { Download, Trash2 } from 'lucide-react'
import { useTable, type Row } from '../lib/useTable'
import { ugx } from '../lib/data'

type Exp = Row & { property_id: string | number | null; category: string; amount: number; note: string; spent_on: string }
type Pay = Row & { amount: number; month: string }
const cats = ['Repairs', 'Security', 'Water & power', 'Salaries', 'Cleaning', 'Taxes', 'Other']
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'
const today = () => new Date().toISOString().slice(0, 10)

export default function ExpensesTab({ properties }: { properties: Row[] }) {
  const ex = useTable<Exp>('expenses'), pays = useTable<Pay>('rent_payments')
  const [f, setF] = useState({ category: 'Repairs', custom: '', property_id: '', amount: '', note: '', spent_on: today() })
  const m = today().slice(0, 7)
  const spent = ex.rows.filter(e => e.spent_on.slice(0, 7) === m), income = pays.rows.filter(p => p.month === m).reduce((a, p) => a + p.amount, 0)
  const total = spent.reduce((a, e) => a + e.amount, 0)
  const pName = (id: string | number | null) => properties.find(p => String(p.id) === String(id))?.name as string | undefined
  const go = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) } }

  const exportCsv = () => {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [['Date', 'Category', 'Property', 'Amount UGX', 'Note'], ...ex.rows.map(e => [e.spent_on, e.category, pName(e.property_id) ?? '', e.amount, e.note])]
    const url = URL.createObjectURL(new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'rx-expenses.csv'; a.click(); URL.revokeObjectURL(url)
  }
  return (
    <div className="mt-4 grid gap-4">
      <section className="rounded-2xl bg-white p-4 ring-1 ring-mist">
        <h2 className="font-semibold">This month ({m})</h2>
        <p className="mt-2 text-sm">Income {ugx(income)} · Expenses {ugx(total)}</p>
        <p className={`font-display text-2xl font-bold ${income - total >= 0 ? 'text-leaf' : 'text-red-700'}`}>Profit {ugx(income - total)}</p>
      </section>
      <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => {
        await ex.add({ property_id: f.property_id || null, category: f.category === 'Other' ? f.custom || 'Other' : f.category, amount: Number(f.amount), note: f.note, spent_on: f.spent_on })
        setF({ ...f, amount: '', note: '', custom: '' }) }, 'Expense saved') }}>
        <h2 className="font-semibold">Record an expense</h2>
        <select className={input} value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{cats.map(c => <option key={c}>{c}</option>)}</select>
        {f.category === 'Other' && <input className={input} required placeholder="Type the category" value={f.custom} onChange={e => setF({ ...f, custom: e.target.value })} />}
        <select className={input} value={f.property_id} onChange={e => setF({ ...f, property_id: e.target.value })}><option value="">Whole business</option>{properties.map(p => <option key={p.id} value={p.id}>{p.name as string}</option>)}</select>
        <input className={input} required inputMode="numeric" placeholder="Amount (UGX)" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} />
        <input className={input} type="date" required value={f.spent_on} onChange={e => setF({ ...f, spent_on: e.target.value })} />
        <input className={input} placeholder="Note (optional)" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
        <button className="rounded-xl bg-lake py-3 font-semibold text-white">Save expense</button>
      </form>
      <button onClick={exportCsv} disabled={ex.rows.length === 0} className="flex items-center justify-center gap-2 rounded-xl bg-white py-3 font-medium ring-1 ring-mist disabled:opacity-50"><Download size={16} />Export expenses (CSV)</button>
      <section><h2 className="mb-2 font-semibold">Recent expenses</h2>
        {ex.rows.length === 0 && <p className="text-sm text-ink/60">No expenses yet.</p>}
        {ex.rows.slice(0, 15).map(e => <div key={e.id} className="mb-2 flex items-center justify-between rounded-xl bg-white p-3 text-sm ring-1 ring-mist"><span><strong>{e.category}</strong> · {pName(e.property_id) ?? 'Whole business'}<br /><span className="text-ink/50">{e.spent_on}{e.note && ` · ${e.note}`}</span></span>
          <span className="flex items-center gap-3"><strong>{ugx(e.amount)}</strong><button aria-label="Delete" onClick={() => go(() => ex.remove(e.id), 'Deleted')}><Trash2 size={15} /></button></span></div>)}</section>
    </div>
  )
}

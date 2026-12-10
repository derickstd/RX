import { useState } from 'react'
import { toast } from 'sonner'
import { Printer, Trash2 } from 'lucide-react'
import { useTable, type Row } from '../lib/useTable'
import { commissionAmount, defaultCfg, payslip, type Cfg } from '../lib/payroll'
import { ugx } from '../lib/data'

type Staff = Row & { name: string; phone: string; job_title: string; base_salary: number; allowance: number; active: boolean }
type Slip = Row & { staff_id: string | number; staff_name: string; month: string; gross: number; nssf_employee: number; nssf_employer: number; paye: number; net: number; paid: boolean; paid_on: string | null }
type Comm = Row & { agent_name: string; agent_phone: string; basis: string; deal_amount: number; rate_type: string; rate: number; amount: number; status: string; note: string; paid_on: string | null }
type Set = Row & { config: Cfg }
type Exp = Row & { property_id: string | number | null; category: string; amount: number; note: string; spent_on: string }
const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3'
const btn = 'w-full rounded-xl bg-lake py-3 font-semibold text-white'
const today = () => new Date().toISOString().slice(0, 10)

export default function Team() {
  const staff = useTable<Staff>('staff'), slips = useTable<Slip>('payslips'), comms = useTable<Comm>('commissions')
  const settings = useTable<Set>('payroll_settings'), exps = useTable<Exp>('expenses')
  const [tab, setTab] = useState<'payroll' | 'commissions'>('payroll')
  const [month, setMonth] = useState(today().slice(0, 7)); const [slip, setSlip] = useState<Slip | null>(null)
  const cfg: Cfg = settings.rows[0]?.config ?? defaultCfg
  const [edit, setEdit] = useState<Cfg | null>(null)
  const go = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) } }

  const [sf, setSf] = useState({ name: '', phone: '', job_title: '', base_salary: '', allowance: '0' })
  const [cf, setCf] = useState({ agent_name: '', agent_phone: '', basis: 'Rent', deal_amount: '', rate_type: 'percent', rate: '', note: '' })
  const monthSlips = slips.rows.filter(p => p.month === month)
  const sum = (k: 'net' | 'paye' | 'nssf_employee' | 'nssf_employer') => monthSlips.reduce((a, p) => a + p[k], 0)

  const runPayroll = () => go(async () => {
    const todo = staff.rows.filter(s => s.active && !monthSlips.some(p => String(p.staff_id) === String(s.id)))
    if (todo.length === 0) throw new Error('Nobody left to pay for this month. Add staff or pick another month.')
    for (const s of todo) {
      const r = payslip(s.base_salary + s.allowance, cfg)
      await slips.add({ staff_id: s.id, staff_name: s.name, month, gross: r.gross, nssf_employee: r.nssfEmployee, nssf_employer: r.nssfEmployer, paye: r.paye, net: r.net, paid: false, paid_on: null })
    }
  }, 'Payslips created')
  // Paying a payslip also books the full employer cost (gross + employer NSSF) as a Salaries expense.
  const pay = (p: Slip) => go(async () => {
    await slips.update(p.id, { paid: true, paid_on: today() })
    await exps.add({ property_id: null, category: 'Salaries', amount: p.gross + p.nssf_employer, note: `Payroll ${p.staff_name} ${p.month}`, spent_on: today() })
  }, 'Marked paid and added to expenses')
  const payComm = (c: Comm) => go(async () => {
    await comms.update(c.id, { status: 'paid', paid_on: today() })
    await exps.add({ property_id: null, category: 'Commissions', amount: c.amount, note: `Commission ${c.agent_name}`, spent_on: today() })
  }, 'Commission paid and added to expenses')

  const owed = comms.rows.filter(c => c.status === 'payable')
  const byAgent = Object.entries(owed.reduce<Record<string, number>>((a, c) => ({ ...a, [c.agent_name]: (a[c.agent_name] ?? 0) + c.amount }), {}))
  const preview = commissionAmount(Number(cf.deal_amount) || 0, cf.rate_type as 'percent' | 'fixed', Number(cf.rate) || 0)

  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Staff pay and commissions</h1>
      <p className="mt-1 text-sm text-ink/60">{staff.live ? 'Saved to your account.' : 'Demo mode: saved in this browser only.'}</p>
      <div className="mt-4 flex rounded-lg bg-mist p-1 text-sm">
        {(['payroll', 'commissions'] as const).map(k => <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md py-2 capitalize ${tab === k ? 'bg-white shadow-sm' : ''}`}>{k}</button>)}
      </div>

      {tab === 'payroll' && <div className="mt-4 grid gap-4">
        <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => { await staff.add({ ...sf, base_salary: Number(sf.base_salary), allowance: Number(sf.allowance) || 0, active: true }); setSf({ name: '', phone: '', job_title: '', base_salary: '', allowance: '0' }) }, 'Staff added') }}>
          <h2 className="font-semibold">Add a staff member</h2>
          <input className={input} required placeholder="Full name" value={sf.name} onChange={e => setSf({ ...sf, name: e.target.value })} />
          <input className={input} placeholder="Job title, e.g. Caretaker" value={sf.job_title} onChange={e => setSf({ ...sf, job_title: e.target.value })} />
          <input className={input} type="tel" placeholder="Phone" value={sf.phone} onChange={e => setSf({ ...sf, phone: e.target.value })} />
          <input className={input} required inputMode="numeric" placeholder="Monthly basic salary (UGX)" value={sf.base_salary} onChange={e => setSf({ ...sf, base_salary: e.target.value })} />
          <input className={input} inputMode="numeric" placeholder="Monthly allowances (UGX)" value={sf.allowance} onChange={e => setSf({ ...sf, allowance: e.target.value })} />
          <button className={btn}>Add staff</button>
        </form>
        {staff.rows.map(s => <div key={s.id} className="flex items-center justify-between rounded-xl bg-white p-3 text-sm ring-1 ring-mist"><span><strong>{s.name}</strong> · {s.job_title}<br /><span className="text-ink/50">{ugx(s.base_salary + s.allowance)} gross / month</span></span>
          <button aria-label="Remove" onClick={() => go(() => staff.remove(s.id), 'Removed')}><Trash2 size={15} /></button></div>)}

        <section className="rounded-2xl bg-white p-4 ring-1 ring-mist">
          <h2 className="font-semibold">Run payroll</h2>
          <input className={input + ' mt-3'} type="month" value={month} onChange={e => setMonth(e.target.value)} />
          <button onClick={runPayroll} className={btn + ' mt-3'}>Create payslips for {month}</button>
          {monthSlips.length > 0 && <p className="mt-3 text-sm">Net pay {ugx(sum('net'))} · PAYE to URA {ugx(sum('paye'))} · NSSF to remit {ugx(sum('nssf_employee') + sum('nssf_employer'))}<br /><span className="text-ink/50">PAYE and NSSF are due by the 15th of the following month.</span></p>}
        </section>
        {monthSlips.map(p => <div key={p.id} className="rounded-xl bg-white p-3 text-sm ring-1 ring-mist">
          <p className="flex justify-between"><strong>{p.staff_name}</strong><span>Net {ugx(p.net)}</span></p>
          <p className="text-ink/50">Gross {ugx(p.gross)} · PAYE {ugx(p.paye)} · NSSF {ugx(p.nssf_employee)}</p>
          <div className="mt-2 flex gap-2">
            {p.paid ? <span className="rounded-lg bg-leaf/15 px-3 py-1.5 text-leaf">Paid {p.paid_on}</span> : <button onClick={() => pay(p)} className="rounded-lg bg-leaf px-3 py-1.5 text-white">Mark paid</button>}
            <button onClick={() => setSlip(p)} className="rounded-lg bg-mist px-3 py-1.5">Payslip</button></div></div>)}
        {slip && <section className="rounded-2xl border-2 border-dashed border-lake bg-white p-5">
          <img src="/rx-logo.png" alt="Rx" className="h-10" /><p className="mt-2 font-display text-xl font-bold">Payslip · {slip.month}</p>
          <p className="mt-2 text-sm leading-7"><strong>{slip.staff_name}</strong><br />Gross pay: {ugx(slip.gross)}<br />PAYE: -{ugx(slip.paye)}<br />NSSF (employee): -{ugx(slip.nssf_employee)}<br /><strong>Net pay: {ugx(slip.net)}</strong><br /><span className="text-ink/50">Employer NSSF (not deducted): {ugx(slip.nssf_employer)}</span></p>
          <button onClick={() => window.print()} className="mt-3 flex items-center gap-2 rounded-xl bg-mist px-4 py-2 print:hidden"><Printer size={16} />Print</button></section>}

        <details className="rounded-2xl bg-white p-4 ring-1 ring-mist" onToggle={e => { if ((e.target as HTMLDetailsElement).open && !edit) setEdit(JSON.parse(JSON.stringify(cfg))) }}>
          <summary className="cursor-pointer font-semibold">Tax and NSSF rates</summary>
          <p className="mt-2 text-sm text-ink/60">Defaults follow the rates in force from 1 July 2026. Uganda changes these with each budget, so confirm against URA and NSSF before relying on them.</p>
          {edit && <div className="mt-3 grid gap-2 text-sm">
            <label>NSSF employee %<input className={input} value={edit.nssfEmployeePct} onChange={e => setEdit({ ...edit, nssfEmployeePct: Number(e.target.value) || 0 })} /></label>
            <label>NSSF employer %<input className={input} value={edit.nssfEmployerPct} onChange={e => setEdit({ ...edit, nssfEmployerPct: Number(e.target.value) || 0 })} /></label>
            {edit.bands.map((b, i) => <div key={i} className="grid grid-cols-2 gap-2">
              <label>Up to (UGX / month)<input className={input} disabled={b.upTo === null} value={b.upTo ?? 'No limit'} onChange={e => setEdit({ ...edit, bands: edit.bands.map((x, j) => j === i ? { ...x, upTo: Number(e.target.value) || 0 } : x) })} /></label>
              <label>Rate %<input className={input} value={b.rate} onChange={e => setEdit({ ...edit, bands: edit.bands.map((x, j) => j === i ? { ...x, rate: Number(e.target.value) || 0 } : x) })} /></label></div>)}
            <button className={btn} onClick={() => go(async () => { const row = settings.rows[0]; if (row) await settings.update(row.id, { config: edit }); else await settings.add({ config: edit }) }, 'Rates saved')}>Save rates</button>
            <button className="rounded-xl bg-mist py-3" onClick={() => setEdit(JSON.parse(JSON.stringify(defaultCfg)))}>Reset to 2026/27 defaults</button></div>}
        </details>
      </div>}

      {tab === 'commissions' && <div className="mt-4 grid gap-4">
        <form className="grid gap-3 rounded-2xl bg-white p-4 ring-1 ring-mist" onSubmit={e => { e.preventDefault(); go(async () => { await comms.add({ agent_name: cf.agent_name, agent_phone: cf.agent_phone, basis: cf.basis, deal_amount: Number(cf.deal_amount) || 0, rate_type: cf.rate_type, rate: Number(cf.rate), amount: preview, status: 'payable', note: cf.note, paid_on: null }); setCf({ ...cf, deal_amount: '', rate: '', note: '' }) }, 'Commission recorded') }}>
          <h2 className="font-semibold">Record a commission</h2>
          <input className={input} required placeholder="Agent or broker name" value={cf.agent_name} onChange={e => setCf({ ...cf, agent_name: e.target.value })} />
          <input className={input} type="tel" placeholder="Phone" value={cf.agent_phone} onChange={e => setCf({ ...cf, agent_phone: e.target.value })} />
          <select className={input} value={cf.basis} onChange={e => setCf({ ...cf, basis: e.target.value })}><option>Rent</option><option>Sale</option><option>Other</option></select>
          <input className={input} inputMode="numeric" placeholder="Deal amount (UGX)" value={cf.deal_amount} onChange={e => setCf({ ...cf, deal_amount: e.target.value })} />
          <div className="grid grid-cols-2 gap-3"><select className={input} value={cf.rate_type} onChange={e => setCf({ ...cf, rate_type: e.target.value })}><option value="percent">Percent</option><option value="fixed">Fixed (UGX)</option></select>
            <input className={input} required inputMode="decimal" placeholder={cf.rate_type === 'percent' ? 'Rate %' : 'Amount'} value={cf.rate} onChange={e => setCf({ ...cf, rate: e.target.value })} /></div>
          <input className={input} placeholder="Note (optional)" value={cf.note} onChange={e => setCf({ ...cf, note: e.target.value })} />
          <p className="text-sm">Commission: <strong>{ugx(preview)}</strong></p>
          <button disabled={preview <= 0} className={btn + ' disabled:opacity-50'}>Save commission</button>
        </form>
        {byAgent.length > 0 && <section className="rounded-2xl bg-sun/30 p-4 text-sm"><h2 className="font-semibold">Payable now</h2>{byAgent.map(([n, v]) => <p key={n}>{n}: <strong>{ugx(v)}</strong></p>)}</section>}
        {comms.rows.length === 0 && <p className="text-ink/60">No commissions recorded yet.</p>}
        {comms.rows.map(c => <div key={c.id} className="flex items-center justify-between rounded-xl bg-white p-3 text-sm ring-1 ring-mist"><span><strong>{c.agent_name}</strong> · {c.basis}<br /><span className="text-ink/50">{c.rate_type === 'percent' ? `${c.rate}% of ${ugx(c.deal_amount)}` : 'Fixed'}{c.note && ` · ${c.note}`}</span></span>
          <span className="text-right"><strong>{ugx(c.amount)}</strong><br />{c.status === 'paid' ? <span className="text-leaf">Paid {c.paid_on}</span> : <button onClick={() => payComm(c)} className="mt-1 rounded-lg bg-leaf px-3 py-1 text-white">Mark paid</button>}</span></div>)}
      </div>}
    </div>
  )
}

import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowDownLeft, ArrowUpRight, Banknote, Coins, Send } from 'lucide-react'
import { useStore } from '../lib/useStore'
import { buy, cashout, cashoutAmount, transfer, type Currency } from '../lib/wallet'
import { ugx } from '../lib/data'

export default function Wallet() {
  const { state, update } = useStore()
  const me = state.users.find(u => u.id === state.meId)!
  const [n, setN] = useState('10'); const [phone, setPhone] = useState(''); const [cur, setCur] = useState<Currency>('UGX')
  const run = (fn: (s: typeof state) => typeof state, ok: string) => {
    try { fn(state); update(fn); toast.success(ok) } catch (e) { toast.error((e as Error).message) }
  }
  const c = Number(n)
  const box = 'rounded-2xl bg-white p-4 ring-1 ring-mist'
  const input = 'w-full rounded-xl border border-mist bg-white px-4 py-3 outline-none focus:border-lake'
  return (
    <div className="px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="rounded-3xl bg-lake p-6 text-white">
        <p className="text-sm text-white/70">Rx credits</p>
        <p className="font-display text-5xl font-extrabold">{me.balance}</p>
        <p className="mt-1 text-sm text-white/70">1 credit = {ugx(state.settings.creditPriceUGX)}</p>
        {me.status !== 'active' && <p className="mt-3 rounded-lg bg-sun px-3 py-2 text-sm font-medium text-lake">Account {me.status}. Contact Rx management to appeal.</p>}
      </div>
      <label className="mt-5 block text-sm font-medium">Credits
        <input className={input + ' mt-1'} inputMode="numeric" value={n} onChange={e => setN(e.target.value)} />
      </label>
      <div className="mt-4 grid gap-3">
        <section className={box}>
          <h2 className="flex items-center gap-2 font-semibold"><Coins size={18} />Buy credits</h2>
          <p className="mt-1 text-sm text-ink/60">Cost: {ugx((c || 0) * state.settings.creditPriceUGX)}. Demo mode adds credits instantly. Live MoMo and card collection connects later.</p>
          <button onClick={() => run(s => buy(s, c), `${c} credits added`)} className="mt-3 w-full rounded-xl bg-lake py-3 font-semibold text-white">Buy {c || 0} credits</button>
        </section>
        <section className={box}>
          <h2 className="flex items-center gap-2 font-semibold"><Send size={18} />Send to another user</h2>
          <input className={input + ' mt-3'} type="tel" placeholder="Their phone, e.g. 0700000002" value={phone} onChange={e => setPhone(e.target.value)} />
          <button onClick={() => run(s => transfer(s, phone, c), 'Credits sent')} className="mt-3 w-full rounded-xl bg-leaf py-3 font-semibold text-white">Send {c || 0} credits</button>
        </section>
        <section className={box}>
          <h2 className="flex items-center gap-2 font-semibold"><Banknote size={18} />Cash out</h2>
          <select className={input + ' mt-3'} value={cur} onChange={e => setCur(e.target.value as Currency)}>
            {(['UGX', 'USD', 'KES', 'RWF'] as const).map(x => <option key={x}>{x}</option>)}
          </select>
          <p className="mt-2 text-sm text-ink/60">You receive about {cashoutAmount(state, c || 0, cur).toLocaleString()} {cur} after the {state.settings.cashoutFeePct}% fee.</p>
          <button onClick={() => run(s => cashout(s, c, cur), 'Cash out requested')} className="mt-3 w-full rounded-xl bg-sun py-3 font-semibold text-lake">Cash out {c || 0} credits</button>
        </section>
      </div>
      <h2 className="mb-2 mt-6 font-display text-xl font-bold">History</h2>
      {state.txs.filter(t => t.userId === me.id).length === 0 ? <p className="text-ink/60">No activity yet. Buy credits to get started.</p> : (
        <ul className="grid gap-2">{state.txs.filter(t => t.userId === me.id).map(t => (
          <li key={t.id} className="flex items-center justify-between rounded-xl bg-white p-3 text-sm ring-1 ring-mist">
            <span className="flex items-center gap-2">{t.credits > 0 ? <ArrowDownLeft size={16} className="text-leaf" /> : <ArrowUpRight size={16} className="text-red-700" />}{t.note}</span>
            <strong>{t.credits > 0 ? '+' : ''}{t.credits}</strong>
          </li>))}</ul>)}
    </div>
  )
}

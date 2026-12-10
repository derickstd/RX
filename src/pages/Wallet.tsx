import { useState } from 'react'
import { toast } from 'sonner'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, Banknote, Coins, Copy, Printer, QrCode, Send, Share2, WalletCards } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useWallet } from '../lib/useWallet'
import { useReferrals } from '../lib/referrals'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { cashoutAmount, type Currency } from '../lib/wallet'
import { ugx } from '../lib/data'

type StatementRow = { id: string; kind: string; note: string; credits: number; at: string }

function localDateValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function formatNote(note: string) {
  const match = /^Cash out ([\d.]+) (UGX|USD|KES|RWF) \(pending payout\)$/.exec(note)
  if (!match) return note
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return note
  return `Cash out ${amount.toLocaleString('en-UG', { maximumFractionDigits: 2 })} ${match[2]} (pending payout)`
}

export default function Wallet() {
  const w = useWallet()
  const referrals = useReferrals()
  const { session, profile, features } = useAuth()
  const state = { settings: w.settings }
  const [n, setN] = useState('10'); const [walletAddress, setWalletAddress] = useState(() => new URLSearchParams(location.search).get('to') ?? ''); const [cur, setCur] = useState<Currency>('UGX')
  const [qrVisible, setQrVisible] = useState(false)
  const [today] = useState(() => localDateValue(new Date()))
  const [statementFrom, setStatementFrom] = useState(() => localDateValue(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [statementTo, setStatementTo] = useState(today)
  const [statementRows, setStatementRows] = useState<StatementRow[] | null>(null)
  const [statementGeneratedAt, setStatementGeneratedAt] = useState('')
  const [statementLoading, setStatementLoading] = useState(false)
  const transferLink = (() => {
    if (!w.walletAddress) return ''
    const url = new URL('/wallet', window.location.origin)
    url.searchParams.set('to', w.walletAddress)
    return url.toString()
  })()
  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast.success(ok) } catch (e) { toast.error((e as Error).message) }
  }
  const c = Number(n)
  const validCredits = Number.isSafeInteger(c) && c > 0
  const copyWalletAddress = async () => {
    try { await navigator.clipboard.writeText(w.walletAddress); toast.success('Wallet address copied') }
    catch (error) { toast.error(`Could not copy wallet address: ${(error as Error).message}`) }
  }
  const shareWallet = async () => {
    if (!transferLink) return toast.error('Your wallet address is not available yet.')
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Send me Rx credits', text: `Transfer credits to ${w.walletAddress}`, url: transferLink })
      } else {
        await navigator.clipboard.writeText(transferLink)
        toast.success('Transfer link copied')
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      toast.error(`Could not share wallet link: ${(error as Error).message}`)
    }
  }
  const sendCredits = async () => {
    try {
      await w.send(walletAddress, c)
      toast.success('Credits sent')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/no rx wallet has that address/i.test(message)) {
        toast.info('No Rx account uses that wallet address. You can invite them to join.')
        referrals.openInvite()
      } else {
        toast.error(message)
      }
    }
  }
  const prepareStatement = async () => {
    if (!statementFrom || !statementTo || statementFrom > statementTo) {
      toast.error('Choose a valid statement date range.')
      return
    }
    setStatementLoading(true)
    setStatementRows(null)
    try {
      let rows: StatementRow[] = []
      if (supabase) {
        if (!session) throw new Error('Sign in to prepare a wallet statement.')
        const from = new Date(`${statementFrom}T00:00:00`)
        const through = new Date(`${statementTo}T00:00:00`)
        through.setDate(through.getDate() + 1)
        const pageSize = 1000
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase.from('credit_ledger')
            .select('id,kind,note,credits,created_at')
            .eq('user_id', session.user.id)
            .gte('created_at', from.toISOString())
            .lt('created_at', through.toISOString())
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1)
          if (error) throw new Error(error.message)
          const page = (data ?? []).map(row => ({
            id: String(row.id),
            kind: row.kind,
            note: row.note ?? '',
            credits: Number(row.credits),
            at: row.created_at ?? '',
          }))
          rows = rows.concat(page)
          if (page.length < pageSize) break
        }
      } else {
        const from = new Date(`${statementFrom}T00:00:00`).getTime()
        const through = new Date(`${statementTo}T00:00:00`)
        through.setDate(through.getDate() + 1)
        rows = w.history.filter(row => {
          const timestamp = new Date(row.at).getTime()
          return Number.isFinite(timestamp) && timestamp >= from && timestamp < through.getTime()
        }).sort((a, b) => a.at.localeCompare(b.at))
      }
      setStatementRows(rows)
      setStatementGeneratedAt(new Date().toLocaleString('en-UG'))
      toast.success(`Statement prepared with ${rows.length} transaction${rows.length === 1 ? '' : 's'}.`)
    } catch (error) {
      toast.error(`Could not prepare statement: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setStatementLoading(false)
    }
  }
  const setStatementDate = (setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setter(event.target.value)
    setStatementRows(null)
    setStatementGeneratedAt('')
  }
  const statementReceived = statementRows?.reduce((total, row) => total + Math.max(row.credits, 0), 0) ?? 0
  const statementSpent = statementRows?.reduce((total, row) => total + Math.max(-row.credits, 0), 0) ?? 0
  const box = 'min-w-0 rounded-2xl border border-mist/80 bg-white p-3 shadow-[0_6px_18px_rgba(14,59,67,.04)] sm:p-4'
  const input = 'w-full min-w-0 rounded-xl border border-mist bg-white px-3 py-2.5 text-sm outline-none transition focus:border-lake focus:ring-2 focus:ring-lake/10'
  if (session && profile && profile.status === 'active' && !['admin', 'manager'].includes(profile.role) && !features.includes('wallet')) {
    return <p className="p-8">Wallet access is disabled for your account. Contact Rx management for help.</p>
  }
  if (w.needLogin) {
    const returnToWallet = `/wallet?to=${encodeURIComponent(walletAddress)}`
    return <p className="p-8">Sign in to use your wallet. <Link to={`/business?next=${encodeURIComponent(returnToWallet)}`} className="underline">Go to Account</Link></p>
  }
  return (
    <>
    <div className="px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:pt-8 print:hidden">
      <header className="mb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-leaf">Your account</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-lake">Wallet</h1>
        <p className="mt-1 text-sm text-ink/60">Manage your Rx credits and recent activity.</p>
      </header>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-lake to-lake-soft p-5 text-white shadow-[0_16px_34px_rgba(14,59,67,.16)] sm:p-7">
        <div aria-hidden="true" className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-white/[0.06] blur-2xl" />
        <div aria-hidden="true" className="absolute bottom-[-5rem] right-24 h-40 w-40 rounded-full bg-sun/10 blur-2xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-white/75"><WalletCards size={17} />Available balance</p>
            <p className="mt-2 font-display text-5xl font-extrabold tracking-tight sm:text-6xl">{w.balance}</p>
            <p className="mt-1 text-sm text-white/70">Rx credits</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm">
            <p className="text-xs text-white/65">Credit value</p>
            <p className="mt-0.5 font-semibold">1 credit = {ugx(state.settings.creditPriceUGX)}</p>
          </div>
        </div>
        {w.status !== 'active' && <p className="relative mt-5 rounded-xl bg-sun px-3 py-2.5 text-sm font-semibold text-lake">Account {w.status}. Contact Rx management to appeal.</p>}
      </section>

      <section className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-mist bg-white p-3 sm:p-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink/55">Your wallet address</p>
          <p className="mt-1 break-all font-mono text-sm font-bold tracking-wide text-lake">{w.walletAddress || (w.walletError ? 'Wallet address unavailable' : 'Loading wallet address…')}</p>
          {w.walletError && <p className="mt-1 text-[11px] text-red-700">Check your connection and apply database migration 017.</p>}
          <p className="mt-1 text-[11px] text-ink/50">Share this address to receive credits; your wallet address is private.</p>
        </div>
        <button type="button" onClick={copyWalletAddress} disabled={!w.walletAddress}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-mist px-3 py-2 text-xs font-semibold text-lake disabled:opacity-50">
          <Copy size={14} />Copy address
        </button>
        <button type="button" onClick={() => void shareWallet()} disabled={!transferLink}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-lake px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
          <Share2 size={14} />Share
        </button>
        <button type="button" onClick={() => setQrVisible(visible => !visible)} disabled={!transferLink} aria-expanded={qrVisible}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-mist px-3 py-2 text-xs font-semibold text-lake disabled:opacity-50">
          <QrCode size={14} />{qrVisible ? 'Hide QR' : 'Show QR'}
        </button>
        {qrVisible && transferLink && <div className="flex w-full flex-col items-center border-t border-mist pt-3">
          <QRCodeSVG value={transferLink} size={192} level="M" includeMargin title="Wallet transfer QR code" />
          <p className="mt-2 text-center text-xs text-ink/55">Scan to open Wallet with your address ready for a transfer.</p>
        </div>}
      </section>

      <section className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-mist bg-white p-3 sm:p-4">
        <label className="w-full text-sm font-semibold text-lake sm:w-44">Credits to transact
          <input className={input + ' mt-1.5'} type="number" min="1" step="1" inputMode="numeric" value={n} onChange={e => setN(e.target.value)} />
        </label>
        <p className="text-xs text-ink/55">Used for buying, sending, and cashing out.</p>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-3">
        <section className={`${box} flex flex-col`}>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lake/10 text-lake"><Coins size={19} /></span>
            <div><h2 className="font-semibold text-lake">Buy credits</h2><p className="text-xs text-ink/55">Add to your balance</p></div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink/60">Total cost <strong className="text-sm text-ink">{ugx((c || 0) * state.settings.creditPriceUGX)}</strong></p>
          <button disabled={!validCredits} onClick={() => run(() => w.buy(c), `${c} credits added`)}
            className="mt-auto w-full rounded-xl bg-lake px-2 py-2.5 text-xs font-semibold text-white transition hover:bg-lake-soft disabled:cursor-not-allowed disabled:opacity-45 sm:mt-4 sm:text-sm">
            Buy {c || 0} credits
          </button>
        </section>

        <section className={`${box} flex flex-col`}>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-leaf/10 text-leaf"><Send size={18} /></span>
            <div className="min-w-0"><h2 className="font-semibold text-lake">Send credits</h2><p className="text-xs text-ink/55">Transfer to a user</p></div>
          </div>
          <label className="mt-4 block text-xs font-medium text-ink/65">Recipient wallet address
            <input className={input + ' mt-1.5'} type="text" autoCapitalize="characters" placeholder="RX-…" value={walletAddress} onChange={e => setWalletAddress(e.target.value)} />
          </label>
          <button disabled={!validCredits || !walletAddress.trim()} onClick={() => void sendCredits()}
            className="mt-auto w-full rounded-xl bg-leaf px-2 py-2.5 text-xs font-semibold text-white transition hover:bg-leaf/90 disabled:cursor-not-allowed disabled:opacity-45 sm:mt-4 sm:text-sm">
            Send {c || 0} credits
          </button>
        </section>

        <section className={`${box} flex flex-col`}>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sun/20 text-lake"><Banknote size={18} /></span>
            <div><h2 className="font-semibold text-lake">Cash out</h2><p className="text-xs text-ink/55">Request a payout</p></div>
          </div>
          <label className="mt-4 block text-xs font-medium text-ink/65">Payout currency
            <select className={input + ' mt-1.5'} value={cur} onChange={e => setCur(e.target.value as Currency)}>
              {(['UGX', 'USD', 'KES', 'RWF'] as const).map(x => <option key={x}>{x}</option>)}
            </select>
          </label>
          <p className="mt-3 rounded-xl bg-paper px-3 py-2 text-xs text-ink/60">
            Estimated payout <strong className="mt-0.5 block text-sm text-lake">{cashoutAmount(state as never, validCredits ? c : 0, cur).toLocaleString('en-UG', { maximumFractionDigits: 2 })} {cur}</strong>
            Fee: {state.settings.cashoutFeePct}%
          </p>
          <button disabled={!validCredits} onClick={() => run(() => w.cash(c, cur), 'Cash out requested')}
            className="mt-auto w-full rounded-xl bg-sun px-2 py-2.5 text-xs font-semibold text-lake transition hover:bg-sun/85 disabled:cursor-not-allowed disabled:opacity-45 sm:mt-4 sm:text-sm">
            Cash out {c || 0} credits
          </button>
        </section>
      </div>

      <section className="mt-7">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink/45">Activity</p><h2 className="mt-0.5 font-display text-xl font-bold text-lake">Recent history</h2></div>
          <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-medium text-ink/60">{w.history.length} transactions</span>
        </div>
        <div className="mb-4 rounded-2xl border border-mist bg-white p-3 sm:p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-ink/65">From
              <input aria-label="Statement start date" className={input + ' mt-1 block'} type="date" max={statementTo || today} value={statementFrom} onChange={setStatementDate(setStatementFrom)} />
            </label>
            <label className="text-xs font-medium text-ink/65">To
              <input aria-label="Statement end date" className={input + ' mt-1 block'} type="date" min={statementFrom} max={today} value={statementTo} onChange={setStatementDate(setStatementTo)} />
            </label>
            <button type="button" onClick={() => void prepareStatement()} disabled={statementLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">
              {statementLoading ? 'Preparing…' : 'Prepare statement'}
            </button>
            {statementRows !== null && <button type="button" onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl border border-mist px-4 py-2.5 text-xs font-semibold text-lake">
              <Printer size={15} />Print statement
            </button>}
          </div>
          <p className="mt-2 text-xs text-ink/55">Choose a period to prepare a complete statement, including transactions beyond the recent activity list.</p>
          {statementRows !== null && <p aria-live="polite" className="mt-2 text-xs font-semibold text-leaf">
            {statementRows.length} transaction{statementRows.length === 1 ? '' : 's'} · Received {statementReceived} credits · Spent {statementSpent} credits
          </p>}
        </div>
        {w.history.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-lake/20 bg-white px-5 py-8 text-center">
            <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl bg-lake/8 text-lake"><Coins size={21} /></span>
            <p className="mt-3 font-semibold text-lake">Your wallet activity will show here</p>
            <p className="mt-1 text-sm text-ink/55">Buy credits to get started.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
            {w.history.map(t => (
              <li key={t.id} className="flex min-w-0 items-start gap-2.5 rounded-2xl border border-mist/80 bg-white p-3 shadow-[0_4px_14px_rgba(14,59,67,.035)]">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${t.credits > 0 ? 'bg-leaf/10 text-leaf' : 'bg-red-50 text-red-700'}`}>
                  {t.credits > 0 ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block line-clamp-2 break-words text-xs font-medium leading-relaxed text-ink">{formatNote(t.note)}</span>
                  <strong className={`mt-1.5 block text-sm ${t.credits > 0 ? 'text-leaf' : 'text-red-700'}`}>{t.credits > 0 ? '+' : ''}{t.credits} credits</strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    {statementRows !== null && <article className="wallet-print-statement hidden bg-white p-8 text-slate-900">
      <header className="border-b border-slate-300 pb-5">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Rx wallet</p>
            <h1 className="mt-2 text-3xl font-bold">Transaction statement</h1>
          </div>
          <div className="text-right text-sm">
            <p className="font-semibold">{profile?.full_name || session?.user.email || 'Rx account'}</p>
            <p className="mt-1 text-slate-600">{w.walletAddress}</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-4 text-sm">
          <p><span className="block text-slate-500">Period</span><strong>{statementFrom} to {statementTo}</strong></p>
          <p><span className="block text-slate-500">Available balance</span><strong>{w.balance} credits</strong></p>
          <p><span className="block text-slate-500">Generated</span><strong>{statementGeneratedAt}</strong></p>
        </div>
      </header>
      <table className="mt-6 w-full border-collapse text-left text-sm">
        <thead><tr className="border-b border-slate-300 text-xs uppercase tracking-wide text-slate-500">
          <th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Description</th><th className="py-2 text-right">Credits</th>
        </tr></thead>
        <tbody>
          {statementRows.map(row => <tr key={row.id} className="border-b border-slate-200 align-top">
            <td className="py-2 pr-3">{row.at ? new Date(row.at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
            <td className="py-2 pr-3">{row.kind.replace(/_/g, ' ')}</td>
            <td className="py-2 pr-3">{formatNote(row.note)}</td>
            <td className="py-2 text-right font-semibold">{row.credits > 0 ? '+' : ''}{row.credits}</td>
          </tr>)}
          {statementRows.length === 0 && <tr><td className="py-5 text-center text-slate-500" colSpan={4}>No transactions in this period.</td></tr>}
        </tbody>
        <tfoot><tr className="border-t-2 border-slate-400 font-semibold">
          <td className="py-3" colSpan={3}>Totals · Received {statementReceived} · Spent {statementSpent}</td>
          <td className="py-3 text-right">{statementReceived - statementSpent}</td>
        </tr></tfoot>
      </table>
      <p className="mt-6 text-xs text-slate-500">This statement lists wallet credit ledger activity for the selected period. Available balance is current at print time.</p>
    </article>}
    <style>{`@media print { @page { margin: 16mm; } html, body, #root, #root > div, #root main { height: auto !important; max-width: none !important; overflow: visible !important; } body { background: white !important; } body * { visibility: hidden !important; } .wallet-print-statement, .wallet-print-statement * { visibility: visible !important; } .wallet-print-statement { display: block !important; position: static; } }`}</style>
    </>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { useStore } from './useStore'
import { buy, cashout, transfer, type Currency, type Settings } from './wallet'

export type Row = { id: string; kind: string; note: string; credits: number; at: string }
type Live = { balance: number; status: string; walletAddress: string; settings: Settings; history: Row[] }
const must = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

export function settingsFromRows(rows: { key: string; value: unknown }[]): Settings {
  const g = (k: string) => rows.find(r => r.key === k)?.value as never
  return { creditPriceUGX: Number(g('credit_price_ugx') ?? 1000), cashoutFeePct: Number(g('cashout_fee_pct') ?? 2),
    transferFeeCredits: Number(g('transfer_fee_credits') ?? 0), rates: g('rates') ?? { UGX: 1, USD: 0.00027, KES: 0.035, RWF: 0.37 },
    brokerApproval: g('broker_approval') ?? 'manual', messageFees: g('message_fees') ?? { sms: 1, email: 0, whatsapp: 1 } }
}

// One wallet API for both modes: Supabase when configured and signed in, browser demo otherwise.
export function useWallet() {
  const { session } = useAuth()
  const { state, update } = useStore()
  const [live, setLive] = useState<Live | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const needLogin = !!supabase && !session

  const refresh = useCallback(async () => {
    if (!supabase || !session) return
    const [p, s, h] = await Promise.all([
      supabase.from('profiles').select('credits,status,wallet_address').eq('id', session.user.id).single(),
      supabase.from('app_settings').select('key,value'),
      supabase.from('credit_ledger').select('id,kind,note,credits,created_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(50),
    ])
    must(p.error); must(s.error); must(h.error)
    setLive({ balance: Number(p.data!.credits), status: p.data!.status, walletAddress: p.data!.wallet_address, settings: settingsFromRows(s.data!), history: (h.data ?? []).map(r => ({ id: String(r.id), kind: r.kind, note: r.note ?? '', credits: Number(r.credits), at: r.created_at ?? '' })) })
    setLoadError(null)
  }, [session])
  useEffect(() => {
    refresh().catch(error => {
      const message = error instanceof Error ? error.message : String(error)
      setLoadError(message)
      toast.error(`Could not load wallet details: ${message}`)
    })
  }, [refresh])

  if (supabase) {
    const run = async (fn: string, args: object) => { const { error } = await supabase!.rpc(fn, args); must(error); await refresh() }
    return { needLogin, ready: !!live, walletError: loadError, balance: live?.balance ?? 0, status: live?.status ?? 'active', walletAddress: live?.walletAddress ?? '',
      settings: live?.settings ?? state.settings, history: live?.history ?? [],
      buy: (c: number) => run('buy_credits_demo', { amount: c }),
      send: (walletAddress: string, c: number) => run('transfer_credits', { to_wallet_address: walletAddress.trim().toUpperCase(), amount: c }),
      cash: (c: number, cur: Currency) => run('request_cashout', { amount: c, cur }) }
  }
  const me = state.users.find(u => u.id === state.meId)!
  const act = async (fn: (s: typeof state) => typeof state) => { fn(state); update(fn) }
  return { needLogin: false, ready: true, walletError: null, balance: me.balance, status: me.status, walletAddress: me.walletAddress, settings: state.settings,
    history: state.txs.filter(t => t.userId === me.id).map(t => ({ id: t.id, kind: t.kind, note: t.note, credits: t.credits, at: t.at })),
    buy: (c: number) => act(s => buy(s, c)), send: (walletAddress: string, c: number) => act(s => transfer(s, walletAddress, c)),
    cash: (c: number, cur: Currency) => act(s => cashout(s, c, cur)) }
}

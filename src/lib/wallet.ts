// Pure wallet logic. Same rules are enforced in supabase/schema.sql for production.
export type Currency = 'UGX' | 'USD' | 'KES' | 'RWF'
export type Settings = {
  creditPriceUGX: number            // 1 credit costs this many UGX (admin sets it)
  rates: Record<Currency, number>   // currency units per 1 UGX (admin sets them)
  cashoutFeePct: number
  transferFeeCredits: number
  brokerApproval: 'auto' | 'manual'
  messageFees: { sms: number; email: number; whatsapp: number } // credits per message, 0 = free
}
export type User = { id: string; name: string; phone: string; walletAddress: string; balance: number; status: 'active' | 'suspended' | 'flagged' }
export type Tx = { id: string; at: string; userId: string; kind: 'buy' | 'transfer_out' | 'transfer_in' | 'cashout' | 'fee'; credits: number; note: string }
export type State = { settings: Settings; users: User[]; txs: Tx[]; meId: string; notices: { at: string; text: string }[] }

export const initial = (): State => ({
  settings: { creditPriceUGX: 1000, rates: { UGX: 1, USD: 0.00027, KES: 0.035, RWF: 0.37 }, cashoutFeePct: 2, transferFeeCredits: 0,
    brokerApproval: 'manual', messageFees: { sms: 1, email: 0, whatsapp: 1 } },
  users: [
    { id: 'u1', name: 'Amina Nakato', phone: '0700000001', walletAddress: 'RX-DEMO-U1', balance: 50, status: 'active' },
    { id: 'u2', name: 'Brian Okello', phone: '0700000002', walletAddress: 'RX-DEMO-U2', balance: 10, status: 'active' },
    { id: 'u3', name: 'Grace Mukamana', phone: '0700000003', walletAddress: 'RX-DEMO-U3', balance: 0, status: 'flagged' },
  ],
  txs: [], meId: 'u1', notices: [],
})

const id = () => Math.random().toString(36).slice(2, 10)
const pos = (n: number) => { if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) throw new Error('Enter a whole number of credits above 0.') }
const find = (s: State, uid: string) => { const u = s.users.find(x => x.id === uid); if (!u) throw new Error('User not found.'); return u }
const active = (u: User) => { if (u.status === 'suspended') throw new Error('This account is suspended. Appeal to the Rx team.') }
const add = (s: State, userId: string, kind: Tx['kind'], credits: number, note: string): State => ({
  ...s, users: s.users.map(u => u.id === userId ? { ...u, balance: u.balance + credits } : u),
  txs: [{ id: id(), at: new Date().toISOString(), userId, kind, credits, note }, ...s.txs],
})

export const buy = (s: State, credits: number): State => { pos(credits); active(find(s, s.meId)); return add(s, s.meId, 'buy', credits, `Bought for UGX ${credits * s.settings.creditPriceUGX}`) }

export const transfer = (s: State, toWalletAddress: string, credits: number): State => {
  pos(credits)
  const me = find(s, s.meId); active(me)
  const to = s.users.find(u => u.walletAddress.toUpperCase() === toWalletAddress.trim().toUpperCase())
  if (!to) throw new Error('No Rx wallet has that address.')
  if (to.id === me.id) throw new Error('You cannot send credits to yourself.')
  active(to)
  const fee = s.settings.transferFeeCredits
  if (me.balance < credits + fee) throw new Error('Not enough credits.')
  let n = add(s, me.id, 'transfer_out', -credits, `To ${to.name}`)
  if (fee) n = add(n, me.id, 'fee', -fee, 'Transfer fee')
  return add(n, to.id, 'transfer_in', credits, `From ${me.name}`)
}

export const cashoutAmount = (s: State, credits: number, cur: Currency) =>
  Math.floor(credits * s.settings.creditPriceUGX * (1 - s.settings.cashoutFeePct / 100) * s.settings.rates[cur] * 100) / 100

export const cashout = (s: State, credits: number, cur: Currency): State => {
  pos(credits); const me = find(s, s.meId); active(me)
  if (me.balance < credits) throw new Error('Not enough credits.')
  return add(s, me.id, 'cashout', -credits, `Cash out ${cashoutAmount(s, credits, cur)} ${cur} (pending payout)`)
}

export const setStatus = (s: State, uid: string, status: User['status']): State => ({ ...s, users: s.users.map(u => u.id === uid ? { ...u, status } : u) })

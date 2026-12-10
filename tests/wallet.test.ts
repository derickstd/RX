import assert from 'node:assert/strict'
import { buy, cashout, cashoutAmount, initial, setStatus, transfer } from '../src/lib/wallet'
const bal = (s: ReturnType<typeof initial>, id: string) => s.users.find(u => u.id === id)!.balance
let s = initial()
s = buy(s, 10); assert.equal(bal(s, 'u1'), 60)
s = transfer(s, 'rx-demo-u2', 20); assert.equal(bal(s, 'u1'), 40); assert.equal(bal(s, 'u2'), 30)
assert.throws(() => transfer(s, 'RX-DEMO-U2', 999), /Not enough/)
assert.throws(() => transfer(s, 'rx-demo-u1', 1), /yourself/)
assert.throws(() => transfer(s, 'RX-DEMO-UNKNOWN', 1), /No Rx wallet/)
assert.throws(() => buy(s, -5), /whole number/)
assert.equal(cashoutAmount(s, 10, 'UGX'), 9800)               // 10 x 1000 less 2% fee
s = cashout(s, 10, 'USD'); assert.equal(bal(s, 'u1'), 30)
s = { ...s, settings: { ...s.settings, transferFeeCredits: 1 } }; s = transfer(s, 'RX-DEMO-U2', 5); assert.equal(bal(s, 'u1'), 24)
s = setStatus(s, 'u2', 'suspended'); assert.throws(() => transfer(s, 'RX-DEMO-U2', 1), /suspended/)
s = setStatus(s, 'u1', 'suspended'); assert.throws(() => buy(s, 1), /suspended/)
const total = s.users.reduce((a, u) => a + u.balance, 0); console.log('All wallet tests passed. Total credits:', total)

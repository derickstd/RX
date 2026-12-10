import assert from 'node:assert/strict'
import { commissionAmount, defaultCfg, paye, payslip } from '../src/lib/payroll'
const b = defaultCfg.bands
assert.equal(paye(300000, b), 0)            // under the 335,000 threshold
assert.equal(paye(335000, b), 0)
assert.equal(paye(410000, b), 15000)        // 20% x 75,000
assert.equal(paye(485000, b), 33750)        // 15,000 + 25% x 75,000
assert.equal(paye(1000000, b), 188250)      // matches an independent published worked example
assert.equal(paye(3000000, b), 788250)
assert.equal(paye(12000000, b), 3688250)    // extra 10% above 10 million
const s = payslip(1000000, defaultCfg)
assert.deepEqual([s.nssfEmployee, s.nssfEmployer, s.paye, s.net], [50000, 100000, 188250, 761750])
assert.equal(commissionAmount(1000000, 'percent', 5), 50000)
assert.equal(commissionAmount(1000000, 'fixed', 75000), 75000)
console.log('All payroll tests passed.')

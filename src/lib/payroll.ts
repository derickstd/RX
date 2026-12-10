// Uganda payroll maths. Rates are editable in the app because they change with each budget.
// Defaults (checked Dec 2026): PAYE bands from 1 July 2026; NSSF 5% employee + 10% employer on gross, no ceiling.
// PAYE is charged on gross pay; the employee's NSSF is not deductible for PAYE. Local Service Tax is not included.
export type Band = { upTo: number | null; rate: number }
export type Cfg = { nssfEmployeePct: number; nssfEmployerPct: number; bands: Band[] }
export const defaultCfg: Cfg = {
  nssfEmployeePct: 5, nssfEmployerPct: 10,
  bands: [{ upTo: 335000, rate: 0 }, { upTo: 410000, rate: 20 }, { upTo: 485000, rate: 25 }, { upTo: 10000000, rate: 30 }, { upTo: null, rate: 40 }],
}

export function paye(gross: number, bands: Band[]): number {
  let tax = 0, lower = 0
  for (const b of bands) {
    const top = b.upTo ?? Infinity
    if (gross > lower) tax += (Math.min(gross, top) - lower) * b.rate / 100
    lower = top
    if (gross <= top) break
  }
  return Math.round(tax)
}

export function payslip(gross: number, cfg: Cfg) {
  const nssfEmployee = Math.round(gross * cfg.nssfEmployeePct / 100)
  const nssfEmployer = Math.round(gross * cfg.nssfEmployerPct / 100)
  const tax = paye(gross, cfg.bands)
  return { gross, nssfEmployee, nssfEmployer, paye: tax, net: gross - nssfEmployee - tax }
}

export const commissionAmount = (deal: number, type: 'percent' | 'fixed', rate: number) =>
  type === 'percent' ? Math.round(deal * rate / 100) : Math.round(rate)

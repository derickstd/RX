import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { ugx } from '../lib/data'

// Sample numbers. Replace with Supabase views once rent and expenses are recorded.
const monthly = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => ({
  m, expected: 12_000_000, collected: [9.5, 10.8, 11.2, 10.1, 11.9, 12][i] * 1_000_000,
}))
const expenses = [
  { name: 'Repairs', value: 3_200_000, c: '#0e3b43' }, { name: 'Security', value: 1_800_000, c: '#2f7d5b' },
  { name: 'Water & power', value: 1_100_000, c: '#f2b632' }, { name: 'Salaries', value: 2_400_000, c: '#1d5560' },
]
const cards = [
  { label: 'Income', value: ugx(11_900_000), up: true, delta: '6%' },
  { label: 'Expenses', value: ugx(8_500_000), up: false, delta: '3%' },
  { label: 'Occupancy', value: '86%', up: true, delta: '2%' },
  { label: 'Arrears', value: ugx(2_100_000), up: false, delta: '9%' },
]

export default function Charts() {
  const [kind, setKind] = useState<'bar' | 'line'>('bar')
  const fmt = (n: number) => `${n / 1_000_000}M`
  return (
    <div className="px-5 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="font-display text-3xl font-extrabold text-lake">Your numbers</h1>
      <p className="mt-1 text-sm text-ink/60">Sample data. It fills with your own once you record rent.</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {cards.map(c => (
          <div key={c.label} className="rounded-2xl bg-white p-4 ring-1 ring-mist">
            <p className="text-sm text-ink/60">{c.label}</p>
            <p className="mt-1 font-display text-lg font-bold">{c.value}</p>
            <p className={`mt-1 flex items-center gap-1 text-xs font-medium ${c.up ? 'text-leaf' : 'text-red-700'}`}>
              {c.up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{c.delta} vs last month
            </p>
          </div>
        ))}
      </div>

      <section className="mt-6 rounded-2xl bg-white p-4 ring-1 ring-mist">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Rent collected vs expected</h2>
          <div className="flex rounded-lg bg-mist p-1 text-xs">
            {(['bar', 'line'] as const).map(k => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-md px-3 py-1 capitalize ${kind === k ? 'bg-white shadow-sm' : ''}`}>{k}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 h-56">
          <ResponsiveContainer>
            {kind === 'bar' ? (
              <BarChart data={monthly}><CartesianGrid vertical={false} stroke="var(--rx-chart-grid)" /><XAxis dataKey="m" tickLine={false} /><YAxis tickFormatter={fmt} width={36} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => ugx(Number(v))} /><Bar dataKey="expected" fill="var(--rx-chart-muted)" radius={[6, 6, 0, 0]} /><Bar dataKey="collected" fill="var(--rx-chart-primary)" radius={[6, 6, 0, 0]} /></BarChart>
            ) : (
              <LineChart data={monthly}><CartesianGrid vertical={false} stroke="var(--rx-chart-grid)" /><XAxis dataKey="m" tickLine={false} /><YAxis tickFormatter={fmt} width={36} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => ugx(Number(v))} /><Line dataKey="expected" stroke="var(--rx-chart-secondary)" strokeDasharray="4 4" dot={false} /><Line dataKey="collected" stroke="var(--rx-chart-primary)" strokeWidth={3} /></LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      <section className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-mist">
        <h2 className="font-semibold">Where the money goes</h2>
        <div className="mt-2 h-52">
          <ResponsiveContainer>
            <PieChart><Pie data={expenses} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
              {expenses.map(e => <Cell key={e.name} fill={e.c} />)}</Pie><Tooltip formatter={(v) => ugx(Number(v))} /></PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-1 text-sm">
          {expenses.map(e => <li key={e.name} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: e.c }} />{e.name}</li>)}
        </ul>
      </section>
    </div>
  )
}

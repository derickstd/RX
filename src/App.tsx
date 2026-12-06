import { Routes, Route, NavLink } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Search, Truck, Wallet as WalletIcon, ChartNoAxesColumn, UserRound } from 'lucide-react'
import Browse from './pages/Browse'
import Detail from './pages/Detail'
import Login from './pages/Login'
import Charts from './pages/Charts'
import Wallet from './pages/Wallet'
import Services from './pages/Services'
import Admin from './pages/Admin'
import RequireRole from './components/RequireRole'

const tabs = [
  { to: '/', label: 'Browse', icon: Search },
  { to: '/services', label: 'Services', icon: Truck },
  { to: '/wallet', label: 'Wallet', icon: WalletIcon },
  { to: '/charts', label: 'Charts', icon: ChartNoAxesColumn },
  { to: '/business', label: 'Account', icon: UserRound },
]

export default function App() {
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col bg-paper">
      <main className="flex-1 overflow-y-auto pb-24">
        <Routes>
          <Route path="/" element={<Browse />} />
          <Route path="/listing/:id" element={<Detail />} />
          <Route path="/business" element={<Login />} />
          <Route path="/services" element={<Services />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/admin" element={<RequireRole roles={['admin', 'manager']}><Admin /></RequireRole>} />
          <Route path="/charts" element={<Charts />} />
        </Routes>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-[1000] mx-auto max-w-xl border-t border-mist bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="grid grid-cols-5">
          {tabs.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} end className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-3 text-xs font-medium ${isActive ? 'text-lake' : 'text-ink/50'}`}>
                {({ isActive }) => (<>
                  <span className={`rounded-full px-5 py-1 transition-colors ${isActive ? 'bg-sun/40' : ''}`}><Icon size={20} /></span>
                  {label}
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Toaster position="top-center" richColors />
    </div>
  )
}

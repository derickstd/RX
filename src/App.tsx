import { Routes, Route, Link, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Search, Truck, Wallet as WalletIcon, PlusCircle, UserRound, MessageCircle } from 'lucide-react'
import { LivePresenceProvider } from './lib/livePresence'
import { VoiceCallProvider } from './lib/voiceCalls'
import { ReferralProvider } from './lib/referrals'
import Browse from './pages/Browse'
import Detail from './pages/Detail'
import Login from './pages/Login'
import Charts from './pages/Charts'
import Wallet from './pages/Wallet'
import Services from './pages/Services'
import Admin from './pages/Admin'
import RequireRole from './components/RequireRole'
import Post from './pages/Post'
import MyHome from './pages/MyHome'
import Manage from './pages/Manage'
import Broker from './pages/Broker'
import Messages from './pages/Messages'
import Access from './pages/Access'
import { WorkspaceProvider } from './lib/workspace'

const tabs = [
  { to: '/', label: 'Homes', icon: Search },
  { to: '/services', label: 'Services', icon: Truck },
  { to: '/post', label: 'List', icon: PlusCircle },
  { to: '/wallet', label: 'Wallet', icon: WalletIcon },
  { to: '/messages', label: 'Inbox', icon: MessageCircle },
  { to: '/business', label: 'Account', icon: UserRound },
]

export default function App() {
  const { pathname } = useLocation()
  return (
    <LivePresenceProvider>
    <ReferralProvider>
    <VoiceCallProvider>
    <WorkspaceProvider>
    <div className="mx-auto flex h-[100dvh] max-w-7xl flex-col overflow-hidden bg-paper shadow-[0_0_60px_rgba(14,59,67,0.12)]">
      <nav aria-label="Main navigation" className="sticky top-0 z-[1000] shrink-0 border-b border-mist/80 bg-white/95 px-1 pt-[env(safe-area-inset-top)] shadow-[0_4px_16px_rgba(14,59,67,0.04)] backdrop-blur-xl sm:px-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Link to="/" aria-label="Rx Homes" className="hidden shrink-0 items-center gap-2.5 sm:flex">
            <img src="/rx-logo.png" alt="" className="h-9 w-9 rounded-xl object-contain" />
            <span className="font-display text-lg font-extrabold tracking-tight text-lake">Rx<span className="ml-1 font-sans text-xs font-medium text-ink/45">homes & living</span></span>
          </Link>
          <ul className="mx-auto flex w-full max-w-6xl items-center justify-around sm:mx-0 sm:w-auto sm:justify-end">
          {tabs.map(({ to, label, icon: Icon }) => {
            const routeActive = pathname === to || pathname.startsWith(`${to}/`) || (to === '/' && pathname.startsWith('/listing/'))
            return <li key={to} className="min-w-0 flex-1 sm:flex-none">
              <Link to={to} aria-label={label} aria-current={routeActive ? 'page' : undefined}
                className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:py-2.5 sm:text-xs ${routeActive ? 'text-lake' : 'text-ink/50 hover:text-lake'}`}>
                <span className={`grid h-8 w-10 place-items-center rounded-xl transition-colors sm:h-8 sm:w-8 ${routeActive ? 'bg-sun text-lake' : 'text-current'}`}>
                  <Icon size={18} strokeWidth={routeActive ? 2.5 : 2} />
                </span>
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          })}
          </ul>
        </div>
      </nav>
      <main className="flex-1 overflow-y-auto pb-6">
        <Routes>
          <Route path="/" element={<Browse />} />
          <Route path="/listing/:id" element={<Detail />} />
          <Route path="/business" element={<Login />} />
          <Route path="/post" element={<RequireRole roles={[]} feature="post_listing"><Post /></RequireRole>} />
          <Route path="/my-home" element={<RequireRole roles={[]} feature="tenant_portal"><MyHome /></RequireRole>} />
          <Route path="/manage" element={<RequireRole roles={[]} feature="property_management"><Manage /></RequireRole>} />
          <Route path="/broker" element={<RequireRole roles={[]} feature="broker_portal"><Broker /></RequireRole>} />
          <Route path="/access" element={<RequireRole roles={[]} feature="staff_access"><Access /></RequireRole>} />
          <Route path="/messages/:conversationId?" element={<Messages />} />
          <Route path="/services" element={<Services />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/admin" element={<RequireRole roles={['admin', 'manager']}><Admin /></RequireRole>} />
          <Route path="/charts" element={<RequireRole roles={[]} feature="insights"><Charts /></RequireRole>} />
        </Routes>
      </main>
      <Toaster position="top-center" richColors />
    </div>
    </WorkspaceProvider>
    </VoiceCallProvider>
    </ReferralProvider>
    </LivePresenceProvider>
  )
}

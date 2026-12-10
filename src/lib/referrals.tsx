import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Gift, QrCode, Share2, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { useAuth } from './auth'

type Summary = { successfulInvites: number; creditsEarned: number }
type ReferralContextValue = { summary: Summary; inviteUrl: string; openInvite: () => void; refreshSummary: () => Promise<void> }
const emptySummary: Summary = { successfulInvites: 0, creditsEarned: 0 }
const ReferralContext = createContext<ReferralContextValue | null>(null)

export function useReferrals() {
  const context = useContext(ReferralContext)
  if (!context) throw new Error('useReferrals must be used inside ReferralProvider')
  return context
}

export function ReferralProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth()
  const userId = session?.user.id
  const [summary, setSummary] = useState(emptySummary)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [qrVisible, setQrVisible] = useState(false)
  let inviteUrl = ''
  if (userId && profile?.id === userId && profile.referral_code) {
    const url = new URL('/business', window.location.origin)
    url.searchParams.set('ref', profile.referral_code)
    inviteUrl = url.toString()
  }

  const refreshSummary = useCallback(async () => {
    if (!supabase || !userId) {
      setSummary(emptySummary)
      return
    }
    const { data, error } = await supabase.rpc('my_referral_summary')
    if (error) throw new Error(error.message)
    const result = data as { successful_invites?: number; credits_earned?: number } | null
    setSummary({
      successfulInvites: Number(result?.successful_invites ?? 0),
      creditsEarned: Number(result?.credits_earned ?? 0),
    })
  }, [userId])

  useEffect(() => {
    const client = supabase
    if (!client || !userId) {
      setSummary(emptySummary)
      return
    }
    let active = true
    const checkReferral = async () => {
      const { data, error } = await client.rpc('complete_my_referral_signup')
      if (error) throw new Error(error.message)
      if (Number(data) > 0) toast.success(`You earned ${data} Rx credits for a verified signup.`)
      await refreshSummary()
    }
    void checkReferral().catch(error => {
      if (active) toast.error(`Could not check referral rewards: ${error instanceof Error ? error.message : String(error)}`)
    })
    return () => { active = false }
  }, [refreshSummary, userId])

  const openInvite = useCallback(() => {
    setInviteOpen(true)
    void refreshSummary().catch(error => toast.error(`Could not refresh referral summary: ${error instanceof Error ? error.message : String(error)}`))
  }, [refreshSummary])
  const closeInvite = () => {
    setInviteOpen(false)
    setQrVisible(false)
  }
  const copyInvite = async () => {
    if (!inviteUrl) return toast.error('Sign in to get your personal invitation link.')
    try { await navigator.clipboard.writeText(inviteUrl); toast.success('Invitation link copied') }
    catch (error) { toast.error(`Could not copy invitation link: ${(error as Error).message}`) }
  }
  const shareInvite = async () => {
    if (!inviteUrl) return toast.error('Sign in to get your personal invitation link.')
    if (!navigator.share) return copyInvite()
    try {
      await navigator.share({ title: 'Join Rx', text: "Join me on Rx. I'll earn 3 credits when you verify your account.", url: inviteUrl })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      toast.error(`Could not share invitation link: ${(error as Error).message}`)
    }
  }

  return (
    <ReferralContext.Provider value={{ summary, inviteUrl, openInvite, refreshSummary }}>
      {children}
      {inviteOpen && <div className="fixed inset-0 z-[1300] grid place-items-center bg-black/45 p-4" role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget) closeInvite()
      }}>
        <section role="dialog" aria-modal="true" aria-labelledby="referral-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun/25 text-lake"><Gift size={20} /></span>
              <div>
                <h2 id="referral-title" className="font-display text-lg font-bold text-lake">Invite someone to Rx</h2>
                <p className="text-xs text-ink/55">Earn 3 credits after they verify their account.</p>
              </div>
            </div>
            <button type="button" onClick={closeInvite} aria-label="Close invite dialog" className="rounded-full p-2 text-ink/55 hover:bg-mist"><X size={18} /></button>
          </div>
          {inviteUrl ? <>
            <label className="mt-4 block text-xs font-medium text-ink/60">Your personal invitation link
              <input readOnly value={inviteUrl} className="mt-1.5 w-full rounded-xl border border-mist bg-paper px-3 py-2.5 text-xs text-ink" />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void copyInvite()} className="flex items-center justify-center gap-2 rounded-xl bg-mist py-2.5 text-sm font-semibold text-lake"><Copy size={16} />Copy link</button>
              <button type="button" onClick={() => void shareInvite()} className="flex items-center justify-center gap-2 rounded-xl bg-lake py-2.5 text-sm font-semibold text-white"><Share2 size={16} />Share invite</button>
            </div>
            <button type="button" onClick={() => setQrVisible(visible => !visible)} aria-expanded={qrVisible}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-mist py-2.5 text-sm font-semibold text-lake">
              <QrCode size={16} />{qrVisible ? 'Hide QR code' : 'Show QR code'}
            </button>
            {qrVisible && <div className="mt-3 flex flex-col items-center rounded-xl bg-paper p-4">
              <QRCodeSVG value={inviteUrl} size={192} level="M" includeMargin title="Rx invitation QR code" />
              <p className="mt-2 text-center text-xs text-ink/55">Scan to open your invitation link.</p>
            </div>}
            <p className="mt-3 text-center text-xs text-ink/50">{summary.successfulInvites} successful {summary.successfulInvites === 1 ? 'invite' : 'invites'} · {summary.creditsEarned} credits earned</p>
          </> : session
            ? <p className="mt-4 rounded-xl bg-paper p-3 text-sm text-ink/65">Your invitation link is unavailable. Confirm migration 019 has been applied, then refresh your account.</p>
            : <div className="mt-4 rounded-xl bg-paper p-3 text-sm text-ink/65">
                Sign in to create a personal invitation link and earn referral credits.
                <Link to="/business" onClick={closeInvite} className="ml-1 font-semibold text-lake underline">Go to Account</Link>
              </div>}
        </section>
      </div>}
    </ReferralContext.Provider>
  )
}

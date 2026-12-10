import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { PhoneCall, PhoneOff, Mic, MicOff } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { useReferrals } from './referrals'

type CallStatus = 'ringing' | 'connecting' | 'connected'
type CallDirection = 'incoming' | 'outgoing'
type VoiceCall = {
  id: string
  caller_id: string
  callee_id: string
  caller_name: string
  callee_name: string
  status: 'ringing' | 'accepted' | 'declined' | 'ended'
  created_at: string
}
type VoiceSignal = {
  call_id: string
  sender_id: string
  signal_type: 'offer' | 'answer' | 'ice'
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit
}
type ActiveCall = {
  id: string
  peerId: string
  peerName: string
  direction: CallDirection
  status: CallStatus
  muted: boolean
}
type VoiceCallContextValue = {
  call: ActiveCall | null
  startCall: (recipientId: string, recipientName: string) => Promise<void>
  answerCall: () => Promise<void>
  declineCall: () => Promise<void>
  endCall: () => Promise<void>
  toggleMute: () => void
}

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null)
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]

export function useVoiceCall() {
  const context = useContext(VoiceCallContext)
  if (!context) throw new Error('useVoiceCall must be used inside VoiceCallProvider')
  return context
}

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const { openInvite } = useReferrals()
  const userId = session?.user.id
  const [call, setCall] = useState<ActiveCall | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const callRef = useRef<ActiveCall | null>(null)
  const peerRef = useRef<RTCPeerConnection | null>(null)
  const peerPromiseRef = useRef<Promise<RTCPeerConnection> | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const queuedIceRef = useRef<RTCIceCandidateInit[]>([])
  const offerStartedRef = useRef<string | null>(null)
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setActiveCall = useCallback((next: ActiveCall | null) => {
    callRef.current = next
    setCall(next)
  }, [])

  const clearMedia = useCallback(() => {
    if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
    ringTimeoutRef.current = null
    peerRef.current?.close()
    peerRef.current = null
    peerPromiseRef.current = null
    localStreamRef.current?.getTracks().forEach(track => track.stop())
    localStreamRef.current = null
    queuedIceRef.current = []
    offerStartedRef.current = null
    setRemoteStream(null)
  }, [])

  const finishCall = useCallback(async (notifyServer = true) => {
    const active = callRef.current
    if (!active) return
    let failure: string | null = null
    if (notifyServer && supabase) {
      const { error } = await supabase.rpc('end_voice_call', { p_call_id: active.id })
      if (error && error.message !== 'Call not found') failure = error.message
    }
    clearMedia()
    setActiveCall(null)
    if (failure) toast.error(`Could not end the call on the server: ${failure}`)
  }, [clearMedia, setActiveCall])

  const sendSignal = useCallback(async (
    active: ActiveCall,
    signalType: VoiceSignal['signal_type'],
    payload: VoiceSignal['payload'],
  ) => {
    if (!supabase || !userId) throw new Error('Sign in to continue the in-app call.')
    const { error } = await supabase.from('voice_call_signals').insert({
      call_id: active.id,
      sender_id: userId,
      recipient_id: active.peerId,
      signal_type: signalType,
      payload,
    })
    if (error) throw new Error(error.message)
  }, [userId])

  const ensurePeer = useCallback(async (active: ActiveCall): Promise<RTCPeerConnection> => {
    if (peerRef.current) return peerRef.current
    if (peerPromiseRef.current) return peerPromiseRef.current
    const pending = (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support in-app voice calls.')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (callRef.current?.id !== active.id) {
        stream.getTracks().forEach(track => track.stop())
        throw new Error('This call has already ended.')
      }

      const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS })
      peerRef.current = peer
      localStreamRef.current = stream
      stream.getTracks().forEach(track => peer.addTrack(track, stream))
      peer.ontrack = event => {
        if (event.streams[0]) setRemoteStream(event.streams[0])
      }
      peer.onicecandidate = event => {
        if (event.candidate) {
          void sendSignal(active, 'ice', event.candidate.toJSON()).catch(error => {
            toast.error(`Could not send call signal: ${(error as Error).message}`)
            void finishCall()
          })
        }
      }
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'connected') {
          const current = callRef.current
          if (current?.id === active.id) setActiveCall({ ...current, status: 'connected' })
        } else if (peer.connectionState === 'failed') {
          toast.error('The voice connection failed. Check your network and try again.')
          void finishCall()
        }
      }
      return peer
    })()
    peerPromiseRef.current = pending
    try { return await pending }
    finally { if (peerPromiseRef.current === pending) peerPromiseRef.current = null }
  }, [finishCall, sendSignal, setActiveCall])

  const startOffer = useCallback(async (active: ActiveCall) => {
    if (offerStartedRef.current === active.id) return
    offerStartedRef.current = active.id
    try {
      const peer = await ensurePeer(active)
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      if (!peer.localDescription) throw new Error('Could not create a call offer.')
      await sendSignal(active, 'offer', peer.localDescription.toJSON())
    } catch (error) {
      toast.error(`Could not start the voice call: ${(error as Error).message}`)
      await finishCall()
    }
  }, [ensurePeer, finishCall, sendSignal])

  const receiveSignal = useCallback(async (signal: VoiceSignal) => {
    const active = callRef.current
    if (!active || active.id !== signal.call_id) return
    try {
      if (signal.signal_type === 'ice') {
        const candidate = signal.payload as RTCIceCandidateInit
        if (peerRef.current?.remoteDescription) await peerRef.current.addIceCandidate(candidate)
        else queuedIceRef.current.push(candidate)
        return
      }

      const peer = await ensurePeer(active)
      if (signal.signal_type === 'offer' && active.direction === 'incoming') {
        await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
        for (const candidate of queuedIceRef.current) await peer.addIceCandidate(candidate)
        queuedIceRef.current = []
        const answer = await peer.createAnswer()
        await peer.setLocalDescription(answer)
        if (!peer.localDescription) throw new Error('Could not create a call answer.')
        await sendSignal(active, 'answer', peer.localDescription.toJSON())
        setActiveCall({ ...active, status: 'connecting' })
      } else if (signal.signal_type === 'answer' && active.direction === 'outgoing') {
        await peer.setRemoteDescription(signal.payload as RTCSessionDescriptionInit)
        for (const candidate of queuedIceRef.current) await peer.addIceCandidate(candidate)
        queuedIceRef.current = []
        setActiveCall({ ...active, status: 'connecting' })
      }
    } catch (error) {
      toast.error(`Could not connect the voice call: ${(error as Error).message}`)
      await finishCall()
    }
  }, [ensurePeer, finishCall, sendSignal, setActiveCall])

  const handleCallRow = useCallback((row: VoiceCall) => {
    if (!userId) return
    const current = callRef.current
    if (current?.id === row.id) {
      if (row.status === 'accepted' && current.direction === 'outgoing' && current.status === 'ringing') {
        setActiveCall({ ...current, status: 'connecting' })
        void startOffer({ ...current, status: 'connecting' })
      } else if (row.status === 'accepted' && current.direction === 'incoming' && current.status === 'ringing') {
        toast('The call was answered on another device.')
        void finishCall(false)
      } else if (row.status === 'declined') {
        toast('The call was declined.')
        void finishCall(false)
      } else if (row.status === 'ended') {
        toast('The call ended.')
        void finishCall(false)
      }
      return
    }
    if (row.callee_id === userId && row.status === 'ringing' && !current) {
      const incoming: ActiveCall = {
        id: row.id,
        peerId: row.caller_id,
        peerName: row.caller_name,
        direction: 'incoming',
        status: 'ringing',
        muted: false,
      }
      setActiveCall(incoming)
      ringTimeoutRef.current = setTimeout(() => {
        if (callRef.current?.id === row.id) {
          toast('The incoming call expired.')
          void finishCall()
        }
      }, 45_000)
    }
  }, [finishCall, setActiveCall, startOffer, userId])

  useEffect(() => {
    if (!supabase || !userId) return
    const channel = supabase.channel(`rx-voice-calls-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_calls' },
        payload => handleCallRow(payload.new as VoiceCall))
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'voice_call_signals', filter: `recipient_id=eq.${userId}`,
      }, payload => { void receiveSignal(payload.new as VoiceSignal) })
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') toast.error(`Call notifications are unavailable (${status}).`)
      })

    void supabase.from('voice_calls').select('*').eq('callee_id', userId).eq('status', 'ringing')
      .gt('created_at', new Date(Date.now() - 60_000).toISOString()).order('created_at', { ascending: false }).limit(1)
      .then(({ data, error }) => {
        if (error) toast.error(`Could not check for incoming calls: ${error.message}`)
        else if (data?.[0]) handleCallRow(data[0] as VoiceCall)
      })

    return () => {
      void channel.unsubscribe()
      if (callRef.current) void finishCall()
      else clearMedia()
    }
  }, [clearMedia, finishCall, handleCallRow, receiveSignal, setActiveCall, userId])

  const startCall = useCallback(async (recipientId: string, recipientName: string) => {
    if (!supabase || !userId) {
      toast.error('Sign in to make an in-app voice call.')
      return
    }
    if (callRef.current) {
      toast.error('Finish your current call before starting another.')
      return
    }
    if (recipientId === userId) {
      toast.info('You cannot call your own Rx account. Invite someone to join instead.')
      openInvite()
      return
    }
    const { data, error } = await supabase.rpc('start_voice_call', { p_recipient: recipientId })
    if (error) {
      if (/choose another rx user to call/i.test(error.message)) {
        toast.info('Invite them to join Rx so you can call each other.')
        openInvite()
        return
      }
      toast.error(error.message)
      return
    }
    const outgoing: ActiveCall = {
      id: data as string,
      peerId: recipientId,
      peerName: recipientName,
      direction: 'outgoing',
      status: 'ringing',
      muted: false,
    }
    setActiveCall(outgoing)
    ringTimeoutRef.current = setTimeout(() => {
      if (callRef.current?.id === outgoing.id) {
        toast('No answer. The call ended.')
        void finishCall()
      }
    }, 45_000)
  }, [finishCall, openInvite, setActiveCall, userId])

  const answerCall = useCallback(async () => {
    const active = callRef.current
    if (!supabase || !active || active.direction !== 'incoming') return
    try {
      await ensurePeer(active)
      setActiveCall({ ...active, status: 'connecting' })
      const { error } = await supabase.rpc('respond_voice_call', { p_call_id: active.id, p_accept: true })
      if (error) throw new Error(error.message)
      if (ringTimeoutRef.current) clearTimeout(ringTimeoutRef.current)
    } catch (error) {
      toast.error(`Could not answer the call: ${(error as Error).message}`)
      await finishCall()
    }
  }, [ensurePeer, finishCall, setActiveCall])

  const declineCall = useCallback(async () => {
    const active = callRef.current
    if (!supabase || !active || active.direction !== 'incoming') return
    const { error } = await supabase.rpc('respond_voice_call', { p_call_id: active.id, p_accept: false })
    if (error) toast.error(`Could not decline the call: ${error.message}`)
    clearMedia()
    setActiveCall(null)
  }, [clearMedia, setActiveCall])

  const toggleMute = useCallback(() => {
    const active = callRef.current
    if (!active || !localStreamRef.current) return
    const muted = !active.muted
    localStreamRef.current.getAudioTracks().forEach(track => { track.enabled = !muted })
    setActiveCall({ ...active, muted })
  }, [setActiveCall])

  useEffect(() => {
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream
  }, [remoteStream])

  return (
    <VoiceCallContext.Provider value={{ call, startCall, answerCall, declineCall, endCall: finishCall, toggleMute }}>
      {children}
      {call && <aside role="dialog" aria-label="Rx voice call" className="fixed bottom-4 left-3 right-3 z-[1200] mx-auto max-w-sm rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-mist sm:left-auto sm:right-5">
        <audio ref={remoteAudioRef} autoPlay playsInline controls aria-label="Call audio" className="mb-3 w-full" />
        <div className="flex items-center gap-2">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-leaf/10 text-leaf"><PhoneCall size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-lake">{call.peerName}</p>
            <p className="text-xs text-ink/60">
              {call.direction === 'incoming' && call.status === 'ringing' ? 'Incoming voice call' :
                call.direction === 'outgoing' && call.status === 'ringing' ? 'Calling in Rx…' :
                  call.status === 'connected' ? 'Connected' : 'Connecting…'}
            </p>
          </div>
        </div>
        {call.direction === 'incoming' && call.status === 'ringing' ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void declineCall()} className="flex items-center justify-center gap-2 rounded-xl bg-red-50 py-2.5 text-sm font-semibold text-red-700"><PhoneOff size={16} />Decline</button>
            <button type="button" onClick={() => void answerCall()} className="flex items-center justify-center gap-2 rounded-xl bg-leaf py-2.5 text-sm font-semibold text-white"><PhoneCall size={16} />Answer</button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={toggleMute} className="flex items-center justify-center gap-2 rounded-xl bg-mist py-2.5 text-sm font-semibold text-lake">
              {call.muted ? <MicOff size={16} /> : <Mic size={16} />}{call.muted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" onClick={() => void finishCall()} className="flex items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white"><PhoneOff size={16} />End call</button>
          </div>
        )}
      </aside>}
    </VoiceCallContext.Provider>
  )
}

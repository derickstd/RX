import { useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'

export default function Appeal({ status }: { status: string }) {
  const [msg, setMsg] = useState('')
  const send = async () => {
    const { error } = await supabase!.rpc('submit_appeal', { p_message: msg })
    if (error) return toast.error(error.message)
    toast.success('Appeal sent. Rx management will review it.'); setMsg('')
  }
  return (
    <div className="mt-4 rounded-2xl bg-sun/30 p-4">
      <p className="font-semibold">Your account is {status}.</p>
      <p className="mt-1 text-sm">If you think this is a mistake, tell Rx management what happened.</p>
      <textarea className="mt-3 w-full rounded-xl border border-mist bg-white p-3" rows={3} value={msg} onChange={e => setMsg(e.target.value)} placeholder="Explain your side" />
      <button onClick={send} disabled={!msg.trim()} className="mt-2 w-full rounded-xl bg-lake py-3 font-semibold text-white disabled:opacity-50">Send appeal</button>
    </div>
  )
}

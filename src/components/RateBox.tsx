import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Star } from 'lucide-react'
import { supabase } from '../lib/supabase'

// Live only. Shows a person's average rating and lets you rate someone you have a tenancy with.
export default function RateBox({ uid, label }: { uid: string | null | undefined; label: string }) {
  const [sum, setSum] = useState<{ avg: number; n: number } | null>(null)
  const [open, setOpen] = useState(false)
  const [score, setScore] = useState('5'); const [comment, setComment] = useState('')
  const load = useCallback(async () => {
    if (!supabase || !uid) return
    const { data } = await supabase.from('rating_summary').select('avg_score,n').eq('user_id', uid).maybeSingle()
    setSum(data ? { avg: Number(data.avg_score), n: Number(data.n) } : null)
  }, [uid])
  useEffect(() => { load() }, [load])
  if (!supabase || !uid) return null
  const send = async () => {
    const { error } = await supabase!.rpc('rate_user', { p_ratee: uid, p_score: Number(score), p_comment: comment })
    if (error) return toast.error(error.message)
    toast.success('Thanks for your rating'); setOpen(false); setComment(''); load()
  }
  return (
    <div className="mt-1 text-sm">
      <span className="inline-flex items-center gap-1"><Star size={14} fill="#f2b632" stroke="#f2b632" />{sum ? `${sum.avg} (${sum.n})` : 'No ratings yet'}</span>
      <button onClick={() => setOpen(!open)} className="ml-3 text-lake underline">{label}</button>
      {open && <div className="mt-2 grid gap-2 rounded-xl bg-mist p-3">
        <select className="rounded-lg border border-mist bg-white px-3 py-2" value={score} onChange={e => setScore(e.target.value)}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} star{n > 1 && 's'}</option>)}</select>
        <input className="rounded-lg border border-mist bg-white px-3 py-2" placeholder="Short comment (optional)" value={comment} onChange={e => setComment(e.target.value)} />
        <button onClick={send} className="rounded-lg bg-lake py-2 font-medium text-white">Submit rating</button></div>}
    </div>
  )
}

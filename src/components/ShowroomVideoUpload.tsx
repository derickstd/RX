import { useRef, useState, type ChangeEvent } from 'react'
import { Clapperboard, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../lib/auth'
import { uploadShowroomVideo, type ShowroomVideo } from '../lib/videos'

export default function ShowroomVideoUpload({
  maxSeconds,
  onUploaded,
}: {
  maxSeconds: number
  onUploaded: (video: ShowroomVideo) => void
}) {
  const { session, profile } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [caption, setCaption] = useState('')

  const selectVideo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!session) {
      toast.error('Sign in to post a reel.')
      return
    }
    if (profile?.status !== 'active') {
      toast.error('An active Rx account is required to post a reel.')
      return
    }
    if (!profile.district?.trim()) {
      toast.error('Set your district in Account settings before posting a reel.')
      return
    }
    setBusy(true)
    try {
      const video = await uploadShowroomVideo(file, session.user.id, maxSeconds, caption)
      onUploaded(video)
      setCaption('')
      toast.success('Your reel is live in the Showroom.')
    } catch (error) {
      toast.error(`Could not post reel: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  return <div className="flex min-w-0 flex-1 items-center gap-2">
    <input ref={inputRef} className="sr-only" type="file" accept="video/mp4,video/webm,video/quicktime"
      aria-label="Choose Showroom reel" disabled={busy} onChange={event => void selectVideo(event)} />
    <label className="sr-only" htmlFor="showroom-caption">Reel caption</label>
    <input id="showroom-caption" value={caption} maxLength={500}
      onChange={event => setCaption(event.target.value)} placeholder="Add a caption…"
      className="min-w-0 flex-1 rounded-xl border border-mist bg-white px-3 py-2.5 text-xs outline-none transition focus:border-lake/40" />
    <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}
      title={`MP4, WebM, or MOV · up to ${maxSeconds} seconds and 25 MB`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-lake px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-lake-soft disabled:opacity-50">
      {busy ? <Clapperboard size={14} className="animate-pulse" /> : <Upload size={14} />}
      <span>{busy ? 'Posting…' : 'Upload'}</span>
    </button>
    <span className="sr-only">MP4, WebM, or MOV. Maximum {maxSeconds} seconds and 25 MB.</span>
  </div>
}

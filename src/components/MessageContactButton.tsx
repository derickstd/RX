import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../lib/auth'
import { startConversation, type MessageContext } from '../lib/messaging'

type Props = {
  recipientId?: string
  contextType: MessageContext
  contextId: string
  label?: string
  className?: string
  onUnavailable?: () => void
}

export default function MessageContactButton({
  recipientId,
  contextType,
  contextId,
  label = 'Message',
  className = '',
  onUnavailable,
}: Props) {
  const { session } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  const openConversation = async () => {
    if (!recipientId) {
      if (onUnavailable) onUnavailable()
      else toast.error('This contact is not registered for in-app messaging.')
      return
    }
    if (!session) {
      const next = `${location.pathname}${location.search}`
      navigate(`/business?next=${encodeURIComponent(next)}`)
      return
    }
    setBusy(true)
    try {
      const id = await startConversation(recipientId, contextType, contextId)
      navigate(`/messages/${id}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" onClick={() => void openConversation()} disabled={busy}
      className={className} aria-label={label} title={label}>
      <MessageCircle size={16} />{busy ? 'Opening…' : label}
    </button>
  )
}

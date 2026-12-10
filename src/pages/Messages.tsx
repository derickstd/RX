import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BriefcaseBusiness, Check, CheckCheck, Clapperboard, Home, Inbox, MessageCircle, Search, Send, Sparkles, Users, Wrench } from 'lucide-react'
import { toast } from 'sonner'
import MessageContactButton from '../components/MessageContactButton'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useWorkspace } from '../lib/workspace'

type Conversation = {
  conversation_id: string
  peer_id: string
  peer_name: string
  context_type: string
  context_id: string
  context_title: string
  updated_at: string
  last_message: string | null
  last_message_at: string | null
  unread_count: number
}

type Message = {
  id: number
  conversation_id: string
  sender_id: string
  body: string
  created_at: string
  read_at: string | null
}

const EMPTY_MESSAGES: Message[] = []
const avatarTones = [
  'from-lake to-lake-soft',
  'from-leaf to-emerald-500',
  'from-amber-500 to-sun',
  'from-cyan-700 to-lake-soft',
]

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'RX'
}

function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const tone = avatarTones[name.length % avatarTones.length]
  const dimensions = size === 'lg' ? 'h-12 w-12 text-sm' : size === 'sm' ? 'h-9 w-9 text-[10px]' : 'h-11 w-11 text-xs'
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${tone} ${dimensions} font-bold text-white shadow-sm`}>
    {initials(name)}
  </span>
}

function clockLabel(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  const now = new Date()
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const daysAgo = Math.round((today - day) / 86_400_000)
  if (daysAgo === 0) return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
  if (daysAgo === 1) return 'Yesterday'
  if (daysAgo < 7) return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date)
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function dayLabel(value: string) {
  const date = new Date(value)
  const now = new Date()
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const daysAgo = Math.round((today - day) / 86_400_000)
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(date)
}

function chatClock(value: string) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

function contextLabel(context: string) {
  if (context === 'listing') return 'Property enquiry'
  if (context === 'provider') return 'Service enquiry'
  if (context === 'video') return 'Showroom reel'
  if (context === 'tenancy') return 'Home & rent'
  return 'Workspace'
}

function ContextIcon({ context }: { context: string }) {
  if (context === 'listing') return <Home size={12} />
  if (context === 'provider') return <Wrench size={12} />
  if (context === 'video') return <Clapperboard size={12} />
  if (context === 'tenancy') return <Users size={12} />
  return <BriefcaseBusiness size={12} />
}

export default function Messages() {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { workspaces } = useWorkspace()
  const [inbox, setInbox] = useState<{ userId: string | null; conversations: Conversation[] }>({ userId: null, conversations: [] })
  const [thread, setThread] = useState<{ userId: string | null; id: string | undefined; messages: Message[]; hasOlder: boolean }>({ userId: null, id: undefined, messages: [], hasOlder: false })
  const [failedThreadId, setFailedThreadId] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [query, setQuery] = useState('')
  const [listMode, setListMode] = useState<'all' | 'unread'>('all')
  const [inboxLiveFor, setInboxLiveFor] = useState<string | null>(null)
  const [threadLiveFor, setThreadLiveFor] = useState<string | null>(null)
  const messageEnd = useRef<HTMLDivElement>(null)
  const activeUserId = useRef<string | null>(session?.user.id ?? null)
  const activeConversation = useRef<string | null>(null)
  const conversations = session && inbox.userId === session.user.id ? inbox.conversations : []
  const loadingInbox = !!session && inbox.userId !== session.user.id
  const messages = thread.userId === session?.user.id && thread.id === conversationId ? thread.messages : EMPTY_MESSAGES
  const hasOlderMessages = thread.userId === session?.user.id && thread.id === conversationId && thread.hasOlder
  const loadingMessages = !!conversationId && (thread.userId !== session?.user.id || thread.id !== conversationId) && failedThreadId !== conversationId
  const lastMessageId = messages[messages.length - 1]?.id
  const unreadCount = conversations.reduce((total, item) => total + item.unread_count, 0)
  const needle = query.trim().toLowerCase()
  const filteredConversations = conversations.filter(conversation =>
    (listMode === 'all' || conversation.unread_count > 0) &&
    (!needle || `${conversation.peer_name} ${conversation.context_title} ${conversation.last_message ?? ''}`.toLowerCase().includes(needle))
  )
  const realtimeKey = conversationId && session ? `${session.user.id}:${conversationId}` : null
  const realtimeActive = !!session && inboxLiveFor === session.user.id && (!conversationId || threadLiveFor === realtimeKey)

  useEffect(() => { activeUserId.current = session?.user.id ?? null }, [session?.user.id])

  const loadInbox = useCallback(async () => {
    if (!supabase || !session) return
    try {
      const { data, error } = await supabase.rpc('my_conversations')
      if (error) throw new Error(error.message)
      if (activeUserId.current !== session.user.id) return
      setInbox({ userId: session.user.id, conversations: (data ?? []) as Conversation[] })
    } catch (error) {
      if (activeUserId.current !== session.user.id) return
      toast.error(`Could not load messages: ${error instanceof Error ? error.message : String(error)}`)
      setInbox({ userId: session.user.id, conversations: [] })
    }
  }, [session])

  const loadMessages = useCallback(async (id: string) => {
    if (!supabase || !session) return
    try {
      const { data, error } = await supabase.from('messages')
        .select('id,conversation_id,sender_id,body,created_at,read_at')
        .eq('conversation_id', id)
        .order('id', { ascending: false })
        .limit(200)
      if (error) throw new Error(error.message)
      if (activeConversation.current !== id || activeUserId.current !== session.user.id) return
      const recentMessages = (data ?? []).reverse() as Message[]
      setThread({ userId: session.user.id, id, messages: recentMessages, hasOlder: recentMessages.length === 200 })
      setFailedThreadId(null)
      const { error: readError } = await supabase.rpc('mark_conversation_read', { p_conversation_id: id })
      if (readError) toast.error(`Could not mark messages as read: ${readError.message}`)
      await loadInbox()
    } catch (error) {
      if (activeConversation.current !== id || activeUserId.current !== session.user.id) return
      setFailedThreadId(id)
      toast.error(`Could not load conversation: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [loadInbox, session])

  useEffect(() => {
    if (!supabase || !session) return
    let active = true
    const client = supabase
    const fetchInbox = async () => {
      try {
        const { data, error } = await client.rpc('my_conversations')
        if (!active || activeUserId.current !== session.user.id) return
        if (error) throw new Error(error.message)
        setInbox({ userId: session.user.id, conversations: (data ?? []) as Conversation[] })
      } catch (error) {
        if (!active || activeUserId.current !== session.user.id) return
        toast.error(`Could not load messages: ${error instanceof Error ? error.message : String(error)}`)
        setInbox({ userId: session.user.id, conversations: [] })
      }
    }
    void fetchInbox()
    return () => { active = false }
  }, [session])

  useEffect(() => {
    if (!supabase || !session) return
    const client = supabase
    const channel = client.channel(`rx-message-inbox:${session.user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        void loadInbox()
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') setInboxLiveFor(session.user.id)
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setInboxLiveFor(current => current === session.user.id ? null : current)
          toast.error(`Live inbox updates are unavailable (${status}).`)
        }
      })
    return () => { void client.removeChannel(channel) }
  }, [loadInbox, session])

  useEffect(() => {
    if (!conversationId || !supabase || !session) {
      activeConversation.current = null
      return
    }
    let active = true
    activeConversation.current = conversationId
    const client = supabase
    const refresh = async () => {
      if (active) await loadMessages(conversationId)
    }
    void refresh()
    const channel = client.channel(`rx-conversation:${conversationId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      }, payload => {
        const incoming = payload.new as Message
        if (!active || incoming.conversation_id !== conversationId) return
        setThread(current => {
          const currentMessages = current.userId === session.user.id && current.id === conversationId ? current.messages : []
          return {
            userId: session.user.id,
            id: conversationId,
            hasOlder: current.userId === session.user.id && current.id === conversationId && current.hasOlder,
            messages: currentMessages.some(message => message.id === incoming.id)
              ? currentMessages
              : [...currentMessages, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id),
          }
        })
        if (incoming.sender_id !== session.user.id) {
          void client.rpc('mark_conversation_read', { p_conversation_id: conversationId })
            .then(({ error }) => { if (error) toast.error(`Could not mark messages as read: ${error.message}`) })
        }
        void loadInbox()
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      }, payload => {
        const updated = payload.new as Message
        if (!active || updated.conversation_id !== conversationId) return
        setThread(current => current.userId === session.user.id && current.id === conversationId
          ? {
            ...current,
            messages: current.messages.map(message => message.id === updated.id
              ? { ...message, read_at: updated.read_at }
              : message),
          }
          : current)
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') setThreadLiveFor(realtimeKey)
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setThreadLiveFor(current => current === realtimeKey ? null : current)
          toast.error(`Live conversation updates are unavailable (${status}).`)
        }
      })
    return () => {
      active = false
      if (activeConversation.current === conversationId) activeConversation.current = null
      void client.removeChannel(channel)
    }
  }, [conversationId, loadInbox, loadMessages, realtimeKey, session])

  useEffect(() => { messageEnd.current?.scrollIntoView({ behavior: 'smooth' }) }, [lastMessageId])

  const selected = conversations.find(conversation => conversation.conversation_id === conversationId)
  const loadOlderMessages = async () => {
    if (!supabase || !conversationId || !messages.length || loadingOlder) return
    setLoadingOlder(true)
    try {
      const { data, error } = await supabase.from('messages')
        .select('id,conversation_id,sender_id,body,created_at,read_at')
        .eq('conversation_id', conversationId)
        .lt('id', messages[0].id)
        .order('id', { ascending: false })
        .limit(200)
      if (error) throw new Error(error.message)
      const earlierMessages = (data ?? []).reverse() as Message[]
      setThread(current => current.userId === session?.user.id && current.id === conversationId
        ? { ...current, messages: [...earlierMessages, ...current.messages], hasOlder: earlierMessages.length === 200 }
        : current)
    } catch (error) {
      toast.error(`Could not load earlier messages: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setLoadingOlder(false)
    }
  }

  const send = async (event: FormEvent) => {
    event.preventDefault()
    const body = draft.trim()
    if (!supabase || !session || !conversationId || !body || body.length > 4000 || sending) return
    setSending(true)
    try {
      const { data, error } = await supabase.from('messages')
        .insert({ conversation_id: conversationId, sender_id: session.user.id, body })
        .select('id,conversation_id,sender_id,body,created_at,read_at')
        .single()
      if (error) throw new Error(error.message)
      setDraft('')
      setThread(current => {
        const currentMessages = current.userId === session.user.id && current.id === conversationId ? current.messages : []
        return {
          userId: session.user.id,
          id: conversationId,
          hasOlder: current.userId === session.user.id && current.id === conversationId && current.hasOlder,
          messages: currentMessages.some(message => message.id === data.id) ? currentMessages : [...currentMessages, data as Message],
        }
      })
      void loadInbox()
    } catch (error) {
      toast.error(`Could not send message: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSending(false)
    }
  }

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  if (!supabase) {
    return <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-14">
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-lake via-lake to-lake-soft p-6 text-white shadow-[0_20px_50px_rgba(14,59,67,.18)] sm:p-10">
        <div aria-hidden="true" className="absolute -right-10 -top-20 h-64 w-64 rounded-full bg-white/[0.07] blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-28 left-10 h-56 w-56 rounded-full bg-sun/15 blur-3xl" />
        <div className="relative">
          <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/10"><MessageCircle size={25} /></span>
          <p className="mt-7 text-xs font-semibold uppercase tracking-[0.18em] text-white/65">Rx communication</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Good conversations start here.</h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-white/75">Connect Supabase to open private conversations with property owners, service providers, tenants, and your workspace team.</p>
        </div>
      </section>
    </div>
  }
  if (!session) {
    return <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-14">
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-lake via-lake to-lake-soft p-6 text-white shadow-[0_20px_50px_rgba(14,59,67,.18)] sm:p-10">
        <div aria-hidden="true" className="absolute -right-10 -top-20 h-64 w-64 rounded-full bg-white/[0.07] blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-28 left-10 h-56 w-56 rounded-full bg-sun/15 blur-3xl" />
        <div className="relative">
          <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/10"><MessageCircle size={25} /></span>
          <p className="mt-7 text-xs font-semibold uppercase tracking-[0.18em] text-white/65">Rx communication</p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Your people, one inbox.</h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-white/75">Message property owners, service providers, tenants, and workspace teammates without leaving Rx.</p>
          <Link to={`/business?next=${encodeURIComponent(conversationId ? `/messages/${conversationId}` : '/messages')}`}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-sun px-4 py-3 text-sm font-bold text-lake shadow-lg transition hover:-translate-y-0.5 hover:bg-amber-300">
            <MessageCircle size={17} />Sign in to your inbox
          </Link>
        </div>
      </section>
    </div>
  }

  return (
    <div className="mx-auto max-w-5xl px-3 pb-4 pt-3 sm:px-5 sm:pt-5">
      <header className={`${conversationId ? 'hidden md:flex' : 'flex'} mb-4 items-end justify-between gap-3`}>
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-leaf sm:text-xs">
            <Sparkles size={13} />Rx communication
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-lake sm:text-3xl">Messages</h1>
          <p className="mt-1 hidden text-sm text-ink/55 sm:block">Good conversations make everything easier.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/" className="hidden items-center gap-1.5 rounded-xl border border-mist bg-white px-3 py-2 text-xs font-semibold text-lake transition hover:border-lake/25 hover:bg-paper sm:inline-flex">
            <Home size={14} />Homes
          </Link>
          <Link to="/services" className="hidden items-center gap-1.5 rounded-xl border border-mist bg-white px-3 py-2 text-xs font-semibold text-lake transition hover:border-lake/25 hover:bg-paper sm:inline-flex">
            <Wrench size={14} />Services
          </Link>
          <div className="flex items-center gap-2 rounded-xl border border-mist bg-white px-3 py-2 shadow-sm">
            <span className={`h-2 w-2 rounded-full ${realtimeActive ? 'bg-leaf shadow-[0_0_0_3px_rgba(47,125,91,.12)]' : 'bg-sun'}`} />
            <span className="text-xs font-semibold text-ink/65">{realtimeActive ? 'Live sync' : 'Connecting'}</span>
          </div>
        </div>
      </header>

      <div className="grid min-h-[68vh] overflow-hidden rounded-[1.75rem] border border-mist/80 bg-white shadow-[0_18px_48px_rgba(14,59,67,.08)] md:h-[calc(100dvh-11rem)] md:min-h-[560px] md:grid-cols-[minmax(290px,350px)_minmax(0,1fr)]">
        <aside className={`${conversationId ? 'hidden md:flex' : 'flex'} min-h-0 flex-col border-b border-mist bg-white md:border-b-0 md:border-r`}>
          <div className="border-b border-mist/80 bg-white p-3.5 sm:p-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-lake">Your inbox</h2>
                <p className="mt-0.5 text-xs text-ink/50">{conversations.length} {conversations.length === 1 ? 'conversation' : 'conversations'}</p>
              </div>
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-lake/5 text-lake"><Inbox size={18} /></span>
            </div>
            <label className="mt-4 flex items-center gap-2.5 rounded-xl border border-mist bg-paper/75 px-3 py-2.5 transition focus-within:border-lake/40 focus-within:bg-white">
              <Search size={16} className="shrink-0 text-ink/40" />
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search conversations"
                aria-label="Search conversations" className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-ink/40" />
              {query && <span className="text-[10px] tabular-nums text-ink/40">{filteredConversations.length}</span>}
            </label>
            <div className="mt-3 flex rounded-xl bg-paper p-1">
              <button type="button" onClick={() => setListMode('all')} aria-pressed={listMode === 'all'}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${listMode === 'all' ? 'bg-white text-lake shadow-sm' : 'text-ink/50 hover:text-lake'}`}>
                All chats
              </button>
              <button type="button" onClick={() => setListMode('unread')} aria-pressed={listMode === 'unread'}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${listMode === 'unread' ? 'bg-white text-lake shadow-sm' : 'text-ink/50 hover:text-lake'}`}>
                Unread{unreadCount > 0 && <span className="ml-1.5 rounded-full bg-sun/30 px-1.5 py-0.5 text-[10px] text-lake">{unreadCount}</span>}
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loadingInbox && (
              <div className="grid gap-2 p-2">
                {[0, 1, 2].map(item => <div key={item} className="flex animate-pulse items-center gap-3 rounded-2xl p-3">
                  <span className="h-11 w-11 rounded-2xl bg-mist" />
                  <span className="min-w-0 flex-1"><span className="block h-3 w-2/3 rounded bg-mist" /><span className="mt-2 block h-2.5 w-full rounded bg-mist/70" /></span>
                </div>)}
              </div>
            )}
            {!loadingInbox && filteredConversations.length === 0 && (
              <div className="px-4 py-9 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-lake/5 text-lake/65">
                  {query || listMode === 'unread' ? <Search size={20} /> : <MessageCircle size={21} />}
                </span>
                <p className="mt-3 text-sm font-semibold text-lake">
                  {query ? 'No matching conversations' : listMode === 'unread' ? 'You’re all caught up' : 'Your inbox is ready'}
                </p>
                <p className="mx-auto mt-1 max-w-[220px] text-xs leading-5 text-ink/50">
                  {query ? 'Try another name, listing, or message.' : listMode === 'unread' ? 'Unread messages will show up here.' : 'Start a conversation from any home or service listing.'}
                </p>
                {!query && listMode === 'all' && <div className="mt-4 flex justify-center gap-2">
                  <Link to="/" className="rounded-lg bg-lake px-3 py-2 text-[11px] font-semibold text-white">Explore homes</Link>
                  <Link to="/services" className="rounded-lg bg-mist px-3 py-2 text-[11px] font-semibold text-lake">Find a service</Link>
                </div>}
              </div>
            )}
            {!loadingInbox && filteredConversations.map(conversation => {
              const active = conversationId === conversation.conversation_id
              return <button key={conversation.conversation_id} type="button"
                onClick={() => navigate(`/messages/${conversation.conversation_id}`)}
                aria-current={active ? 'page' : undefined}
                className={`group mb-1 flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition duration-200 ${
                  active ? 'border-lake/10 bg-lake/[0.055] shadow-sm' : 'border-transparent hover:border-mist/80 hover:bg-paper/75'
                }`}>
                <Avatar name={conversation.peer_name} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate text-[13px] ${conversation.unread_count ? 'font-bold text-lake' : 'font-semibold text-ink/85'}`}>{conversation.peer_name}</span>
                    <time className="shrink-0 text-[10px] text-ink/40">{clockLabel(conversation.last_message_at ?? conversation.updated_at)}</time>
                  </span>
                  <span className="mt-1 flex min-w-0 items-center gap-1 text-[10px] font-medium text-lake/60">
                    <ContextIcon context={conversation.context_type} />
                    <span className="truncate">{conversation.context_title || contextLabel(conversation.context_type)}</span>
                  </span>
                  <span className="mt-1.5 flex items-center justify-between gap-2">
                    <span className={`block truncate text-xs ${conversation.unread_count ? 'font-semibold text-ink/75' : 'text-ink/50'}`}>
                      {conversation.last_message || 'Start a conversation'}
                    </span>
                    {conversation.unread_count > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-lake px-1 text-[10px] font-bold text-white">{conversation.unread_count}</span>}
                  </span>
                </span>
              </button>
            })}
          </div>

          {workspaces.length > 0 && (
            <div className="border-t border-mist/80 bg-paper/60 p-3.5 sm:p-4">
              <p className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-ink/45">
                <Users size={13} />Your workspaces
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {workspaces.map(workspace => <MessageContactButton key={workspace.owner}
                  recipientId={workspace.owner} contextType="workspace" contextId={workspace.owner}
                  label={workspace.owner_name || 'Workspace'}
                  className="inline-flex max-w-[190px] shrink-0 items-center gap-1.5 rounded-xl border border-mist bg-white px-3 py-2 text-xs font-semibold text-lake shadow-sm transition hover:border-lake/25 hover:bg-lake/[0.03]" />)}
              </div>
            </div>
          )}
        </aside>

        <section className={`${conversationId ? 'flex' : 'hidden md:flex'} min-h-[68vh] min-w-0 flex-col bg-paper/40`}>
          {!conversationId ? (
            <div className="relative hidden flex-1 flex-col items-center justify-center overflow-hidden p-8 text-center md:flex">
              <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lake/[0.035] blur-3xl" />
              <div className="relative">
                <span className="mx-auto grid h-20 w-20 place-items-center rounded-[1.75rem] bg-gradient-to-br from-lake to-lake-soft text-white shadow-[0_16px_34px_rgba(14,59,67,.2)]">
                  <MessageCircle size={33} />
                </span>
                <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.2em] text-leaf">Stay connected</p>
                <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-lake">A better way to get things moving.</h2>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-ink/55">Choose a conversation or start with a property, a local service, or your workspace team.</p>
                <div className="mt-6 flex justify-center gap-2">
                  <Link to="/" className="inline-flex items-center gap-2 rounded-xl bg-lake px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-lake-soft"><Home size={14} />Browse homes</Link>
                  <Link to="/services" className="inline-flex items-center gap-2 rounded-xl border border-mist bg-white px-4 py-2.5 text-xs font-semibold text-lake transition hover:-translate-y-0.5 hover:border-lake/25"><Wrench size={14} />Services</Link>
                </div>
              </div>
            </div>
          ) : !selected && !loadingInbox ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-lake/5 text-lake/55"><Inbox size={23} /></span>
              <p className="mt-3 font-semibold text-lake">Conversation unavailable</p>
              <p className="mt-1 max-w-xs text-sm leading-5 text-ink/55">It may have been removed or your account may not have access.</p>
              <button type="button" onClick={() => navigate('/messages')} className="mt-4 rounded-lg bg-lake px-4 py-2 text-xs font-semibold text-white">Back to inbox</button>
            </div>
          ) : (
            <>
              <header className="z-10 flex min-w-0 items-center gap-3 border-b border-mist/80 bg-white/90 px-3 py-3 backdrop-blur-xl sm:px-5">
                <button type="button" onClick={() => navigate('/messages')} aria-label="Back to inbox"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-paper text-lake transition hover:bg-mist md:hidden">
                  <ArrowLeft size={18} />
                </button>
                <Avatar name={selected?.peer_name ?? 'Rx member'} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-bold text-lake sm:text-base">{selected?.peer_name ?? 'Conversation'}</h2>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-ink/50">
                    <ContextIcon context={selected?.context_type ?? ''} />
                    <span className="truncate">{selected?.context_title ?? 'Loading conversation…'}</span>
                  </p>
                </div>
                <div className="hidden items-center gap-1.5 rounded-full border border-leaf/15 bg-leaf/[0.07] px-2.5 py-1.5 sm:flex">
                  <span className={`h-1.5 w-1.5 rounded-full ${realtimeActive ? 'bg-leaf' : 'bg-sun'}`} />
                  <span className="text-[10px] font-semibold text-lake">{realtimeActive ? 'Live' : 'Syncing'}</span>
                </div>
              </header>

              <div role="log" aria-live="polite" aria-relevant="additions text"
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(14,59,67,.035),transparent_58%)] px-3 py-4 sm:px-6 sm:py-6">
                {loadingMessages && messages.length === 0 && (
                  <div className="m-auto flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-medium text-ink/55 shadow-sm"><span className="h-2 w-2 animate-pulse rounded-full bg-leaf" />Opening conversation…</div>
                )}
                {failedThreadId === conversationId && messages.length === 0 && (
                  <p className="m-auto max-w-sm rounded-2xl border border-red-100 bg-white p-4 text-center text-sm text-red-700 shadow-sm">Could not load this conversation. Check your connection and return to the inbox to retry.</p>
                )}
                {!loadingMessages && failedThreadId !== conversationId && messages.length === 0 && (
                  <div className="m-auto max-w-xs text-center">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white text-lake shadow-sm"><MessageCircle size={23} /></span>
                    <p className="mt-3 text-sm font-semibold text-lake">Say hello to {selected?.peer_name ?? 'get started'}</p>
                    <p className="mt-1 text-xs leading-5 text-ink/50">Your messages about {selected?.context_title || 'this conversation'} will stay together here.</p>
                  </div>
                )}
                {hasOlderMessages && <button type="button" onClick={() => void loadOlderMessages()} disabled={loadingOlder}
                  className="self-center rounded-full border border-mist bg-white px-3.5 py-2 text-[11px] font-semibold text-lake shadow-sm transition hover:border-lake/20 disabled:opacity-50">
                  {loadingOlder ? 'Loading earlier messages…' : 'Load earlier messages'}
                </button>}
                {messages.map((message, index) => {
                  const mine = message.sender_id === session.user.id
                  const previous = messages[index - 1]
                  const showDay = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString()
                  const showAvatar = !mine && (!previous || previous.sender_id !== message.sender_id || showDay)
                  return <Fragment key={message.id}>
                    {showDay && <div className="my-1 flex items-center gap-3 self-center">
                      <span className="h-px w-8 bg-mist" /><time className="rounded-full border border-mist/70 bg-white/85 px-3 py-1 text-[10px] font-semibold text-ink/45 shadow-sm">{dayLabel(message.created_at)}</time><span className="h-px w-8 bg-mist" />
                    </div>}
                    <div className={`flex max-w-[92%] items-end gap-2 sm:max-w-[78%] ${mine ? 'self-end' : 'self-start'}`}>
                      {!mine && (showAvatar
                        ? <Avatar name={selected?.peer_name ?? 'Rx member'} size="sm" />
                        : <span aria-hidden="true" className="w-9 shrink-0" />)}
                      <div className={`min-w-0 rounded-2xl px-3.5 py-2.5 shadow-sm sm:px-4 ${mine
                        ? 'rounded-br-md bg-gradient-to-br from-lake to-lake-soft text-white'
                        : 'rounded-bl-md border border-mist/70 bg-white text-ink'}`}>
                        <p className="whitespace-pre-wrap break-words text-[13px] leading-5">{message.body}</p>
                        <p className={`mt-1.5 flex items-center justify-end gap-1 text-[10px] ${mine ? 'text-white/60' : 'text-ink/40'}`}>
                          <time>{chatClock(message.created_at)}</time>
                          {mine && (message.read_at ? <CheckCheck size={13} aria-label="Read" /> : <Check size={12} aria-label="Sent" />)}
                        </p>
                      </div>
                    </div>
                  </Fragment>
                })}
                <div ref={messageEnd} />
              </div>

              <form onSubmit={event => void send(event)} className="border-t border-mist/80 bg-white p-3 sm:px-5 sm:py-4">
                <div className="flex items-end gap-2 rounded-2xl border border-mist bg-paper/65 p-2 transition focus-within:border-lake/30 focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(14,59,67,.04)]">
                  <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={handleComposerKeyDown}
                    maxLength={4000} rows={1} placeholder="Write a message…" aria-label="Message"
                    className="max-h-32 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-5 outline-none placeholder:text-ink/40" />
                  <button type="submit" disabled={!draft.trim() || sending}
                    aria-label={sending ? 'Sending message' : 'Send message'}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lake text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-lake-soft disabled:translate-y-0 disabled:opacity-40">
                    <Send size={16} />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-ink/40">
                  <span>Enter to send · Shift + Enter for a new line</span>
                  <span className={draft.length > 3800 ? 'font-semibold text-amber-700' : ''}>{draft.length}/4000</span>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
      <p className={`${conversationId ? 'hidden md:block' : 'block'} mt-3 text-center text-[10px] text-ink/40`}>
        Conversations are private to the participants.
      </p>
    </div>
  )
}

-- Run after 017_wallet_addresses.sql to enable authenticated in-app voice calls.
create table if not exists public.voice_calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  caller_name text not null,
  callee_name text not null,
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'declined', 'ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (caller_id <> callee_id)
);

create index if not exists voice_calls_callee_status_idx
  on public.voice_calls (callee_id, status, created_at desc);
create index if not exists voice_calls_caller_status_idx
  on public.voice_calls (caller_id, status, created_at desc);

alter table public.voice_calls enable row level security;
drop policy if exists "participants read voice calls" on public.voice_calls;
create policy "participants read voice calls" on public.voice_calls
  for select to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid());

create table if not exists public.voice_call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.voice_calls(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  signal_type text not null check (signal_type in ('offer', 'answer', 'ice')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists voice_call_signals_recipient_idx
  on public.voice_call_signals (recipient_id, call_id, created_at);

alter table public.voice_call_signals enable row level security;
drop policy if exists "participants receive voice signals" on public.voice_call_signals;
create policy "participants receive voice signals" on public.voice_call_signals
  for select to authenticated
  using (recipient_id = auth.uid());
drop policy if exists "participants send voice signals" on public.voice_call_signals;
create policy "participants send voice signals" on public.voice_call_signals
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.voice_calls c
      where c.id = voice_call_signals.call_id
        and c.status = 'accepted'
        and (
          (c.caller_id = auth.uid() and c.callee_id = voice_call_signals.recipient_id)
          or (c.callee_id = auth.uid() and c.caller_id = voice_call_signals.recipient_id)
        )
    )
  );

create or replace function public.start_voice_call(p_recipient uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller profiles;
  callee profiles;
  call_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to make an in-app call'; end if;
  if p_recipient is null or p_recipient = auth.uid() then raise exception 'Choose another Rx user to call'; end if;

  if auth.uid() < p_recipient then
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
    perform pg_advisory_xact_lock(hashtextextended(p_recipient::text, 0));
  else
    perform pg_advisory_xact_lock(hashtextextended(p_recipient::text, 0));
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  end if;

  update public.voice_calls set status = 'ended', updated_at = now()
  where status = 'ringing' and created_at < now() - interval '1 minute';
  update public.voice_calls set status = 'ended', updated_at = now()
  where status = 'accepted' and created_at < now() - interval '4 hours';
  delete from public.voice_call_signals where created_at < now() - interval '1 day';
  delete from public.voice_calls where status in ('declined', 'ended') and updated_at < now() - interval '30 days';

  if exists (
    select 1 from public.voice_calls
    where status in ('ringing', 'accepted')
      and (caller_id in (auth.uid(), p_recipient) or callee_id in (auth.uid(), p_recipient))
  ) then raise exception 'One of you is already in an Rx call'; end if;

  select * into caller from public.profiles where id = auth.uid();
  select * into callee from public.profiles where id = p_recipient;
  if caller.id is null or callee.id is null then raise exception 'Rx account not found'; end if;
  if caller.status <> 'active' or callee.status <> 'active' then raise exception 'Account is not available for calls'; end if;
  if not exists (select 1 from public.listings where owner = callee.id and status = 'approved')
     and not exists (select 1 from public.providers where owner = callee.id and status = 'approved') then
    raise exception 'This Rx user has no active listing for in-app calls';
  end if;

  insert into public.voice_calls (caller_id, callee_id, caller_name, callee_name)
  values (caller.id, callee.id, coalesce(nullif(trim(caller.full_name), ''), 'Rx user'),
    coalesce(nullif(trim(callee.full_name), ''), 'Rx user'))
  returning id into call_id;
  return call_id;
end
$$;

create or replace function public.respond_voice_call(p_call_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to answer an Rx call'; end if;
  update public.voice_calls
  set status = case when p_accept then 'accepted' else 'declined' end,
      updated_at = now()
  where id = p_call_id and callee_id = auth.uid() and status = 'ringing'
    and created_at > now() - interval '1 minute';
  if not found then raise exception 'This call has expired or is no longer available'; end if;
end
$$;

create or replace function public.end_voice_call(p_call_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in to end an Rx call'; end if;
  update public.voice_calls
  set status = 'ended', updated_at = now()
  where id = p_call_id and (caller_id = auth.uid() or callee_id = auth.uid())
    and status in ('ringing', 'accepted');
  if not found then raise exception 'Call not found'; end if;
  delete from public.voice_call_signals where call_id = p_call_id;
end
$$;

revoke all on function public.start_voice_call(uuid) from public, anon;
revoke all on function public.respond_voice_call(uuid, boolean) from public, anon;
revoke all on function public.end_voice_call(uuid) from public, anon;
grant execute on function public.start_voice_call(uuid) to authenticated;
grant execute on function public.respond_voice_call(uuid, boolean) to authenticated;
grant execute on function public.end_voice_call(uuid) to authenticated;
grant select on public.voice_calls, public.voice_call_signals to authenticated;
grant insert on public.voice_call_signals to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.voice_calls;
exception when duplicate_object then null;
end
$$;

do $$
begin
  alter publication supabase_realtime add table public.voice_call_signals;
exception when duplicate_object then null;
end
$$;

notify pgrst, 'reload schema';

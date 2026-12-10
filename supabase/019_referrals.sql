-- Run after 018_internal_voice_calls.sql to enable verified-signup referral rewards.
create sequence if not exists public.referral_code_seq;

alter table public.profiles
  add column if not exists referral_code text;

update public.profiles
set referral_code = 'RX-INV-' || lpad(nextval('public.referral_code_seq')::text, 8, '0')
where referral_code is null;

alter table public.profiles
  alter column referral_code set default ('RX-INV-' || lpad(nextval('public.referral_code_seq')::text, 8, '0')),
  alter column referral_code set not null;

create unique index if not exists profiles_referral_code_uidx
  on public.profiles (referral_code);

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  invitee_id uuid not null unique references public.profiles(id) on delete cascade,
  referral_code text not null,
  reward_credits integer not null default 3 check (reward_credits > 0),
  created_at timestamptz not null default now(),
  check (inviter_id <> invitee_id)
);

create index if not exists referrals_inviter_created_idx
  on public.referrals (inviter_id, created_at desc);
alter table public.referrals enable row level security;

create or replace function public.complete_my_referral_signup()
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  invitee uuid := auth.uid();
  signup auth.users;
  code text;
  inviter uuid;
  referral_id uuid;
  reward integer := 3;
begin
  if invitee is null then raise exception 'Sign in to complete a referral'; end if;

  select * into signup from auth.users where id = invitee;
  if signup.id is null
    or (signup.email_confirmed_at is null and signup.phone_confirmed_at is null) then
    return 0;
  end if;

  code := upper(trim(coalesce(signup.raw_user_meta_data ->> 'referral_code', '')));
  if code = '' then return 0; end if;

  select id into inviter from public.profiles where referral_code = code;
  if inviter is null or inviter = invitee then return 0; end if;

  perform 1 from public.profiles where id in (inviter, invitee) order by id for update;
  if exists (select 1 from public.profiles where id = inviter and status = 'suspended') then return 0; end if;

  insert into public.referrals (inviter_id, invitee_id, referral_code, reward_credits)
  values (inviter, invitee, code, reward)
  on conflict (invitee_id) do nothing
  returning id into referral_id;
  if referral_id is null then return 0; end if;

  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits + reward where id = inviter;
  insert into public.credit_ledger (user_id, kind, credits, note, ref)
  values (inviter, 'referral_reward', reward, 'Reward for a verified Rx signup', invitee::text);
  return reward;
end
$$;

create or replace function public.my_referral_summary()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'successful_invites', count(*),
    'credits_earned', coalesce(sum(reward_credits), 0)
  )
  from public.referrals
  where inviter_id = auth.uid()
$$;

revoke all on function public.complete_my_referral_signup() from public, anon;
revoke all on function public.my_referral_summary() from public, anon;
grant execute on function public.complete_my_referral_signup() to authenticated;
grant execute on function public.my_referral_summary() to authenticated;

notify pgrst, 'reload schema';

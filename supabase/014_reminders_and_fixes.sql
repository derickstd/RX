-- Run in a NEW query tab, after 013. Safe to re-run. Contains:
--  1) FIX: wallet functions blocked by the profile-protection rule for non-admin users
--  2) Reminders: in-app notifications, charged WhatsApp reminders, a free automatic daily reminder job
--  3) Provider photos: completes the 011 file (adds the missing upload rules)

-- ===== 1) Wallet fix =====
create or replace function norm_phone(p text) returns text language sql immutable as $$
  select case when regexp_replace(coalesce(p,''),'\D','','g') ~ '^0' then '256' || substr(regexp_replace(p,'\D','','g'),2)
              else regexp_replace(coalesce(p,''),'\D','','g') end $$;

create or replace function transfer_credits(to_phone text, amount bigint) returns void language plpgsql security definer set search_path = public as $$
declare me profiles; them profiles; tid uuid; fee bigint;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  select id into tid from profiles where norm_phone(phone) = norm_phone(to_phone) and phone is not null order by created_at limit 1;
  if tid is null then raise exception 'No user with that phone'; end if;
  if tid = auth.uid() then raise exception 'Cannot send to yourself'; end if;
  perform set_config('rx.system', '1', true);
  perform 1 from profiles where id in (auth.uid(), tid) order by id for update;   -- same lock order for everyone: no deadlocks
  select * into me from profiles where id = auth.uid(); select * into them from profiles where id = tid;
  if me.status = 'suspended' or them.status = 'suspended' then raise exception 'Account suspended'; end if;
  select (value#>>'{}')::bigint into fee from app_settings where key = 'transfer_fee_credits';
  if me.credits < amount + coalesce(fee,0) then raise exception 'Not enough credits'; end if;
  update profiles set credits = credits - amount - coalesce(fee,0) where id = me.id;
  update profiles set credits = credits + amount where id = them.id;
  insert into credit_ledger(user_id,kind,credits,note) values (me.id,'transfer_out',-amount,'To '||coalesce(them.full_name,to_phone)),
    (them.id,'transfer_in',amount,'From '||coalesce(me.full_name,'user'));
end $$;

create or replace function buy_credits_demo(amount bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select (value#>>'{}')::boolean from app_settings where key='demo_payments'), false) is not true then raise exception 'Buying credits needs a real payment'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if (select status from profiles where id = auth.uid()) = 'suspended' then raise exception 'Account suspended'; end if;
  perform set_config('rx.system', '1', true);
  update profiles set credits = credits + amount where id = auth.uid();
  insert into credit_ledger(user_id,kind,credits,note) values (auth.uid(),'buy',amount,'Test purchase');
end $$;

create or replace function request_cashout(amount bigint, cur text) returns void language plpgsql security definer set search_path = public as $$
declare me profiles; price numeric; pct numeric; rate numeric; payout numeric;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if cur not in ('UGX','USD','KES','RWF') then raise exception 'Unsupported currency'; end if;
  perform set_config('rx.system', '1', true);
  select * into me from profiles where id = auth.uid() for update;
  if me.status = 'suspended' then raise exception 'Account suspended'; end if;
  if me.credits < amount then raise exception 'Not enough credits'; end if;
  select (value#>>'{}')::numeric into price from app_settings where key='credit_price_ugx';
  select (value#>>'{}')::numeric into pct from app_settings where key='cashout_fee_pct';
  select (value->>cur)::numeric into rate from app_settings where key='rates';
  payout := floor(amount * price * (1 - pct/100) * rate * 100) / 100;
  update profiles set credits = credits - amount where id = me.id;
  insert into cashouts(user_id,credits,currency,amount) values (me.id,amount,cur,payout);
  insert into credit_ledger(user_id,kind,credits,note) values (me.id,'cashout',-amount,'Cash out '||payout||' '||cur||' (pending payout)');
end $$;

-- ===== 2) Reminders =====
create table if not exists notifications (id bigserial primary key, user_id uuid not null references profiles on delete cascade,
  title text not null, body text, read boolean not null default false, created_at timestamptz default now());
alter table notifications enable row level security;
drop policy if exists "own notifications" on notifications; create policy "own notifications" on notifications for select using (user_id = auth.uid());
drop policy if exists "mark own read" on notifications; create policy "mark own read" on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists outbox (id bigserial primary key, owner uuid not null references profiles, tenant_id bigint references tenants on delete set null,
  channel text not null check (channel in ('in_app','whatsapp','sms','email')), body text not null, cost bigint not null default 0,
  status text not null default 'sent', created_at timestamptz default now());
alter table outbox enable row level security;
drop policy if exists "see own outbox" on outbox; create policy "see own outbox" on outbox for select using (owner = auth.uid() or is_admin() or has_access(owner, 'rent'));

-- Charges the business owner the admin-set price (app_settings.message_fees). SMS and email stay off until a sender is connected.
create or replace function send_reminder(p_tenant bigint, p_channel text, p_body text) returns void language plpgsql security definer set search_path = public as $$
declare t tenants; fee bigint := 0; bal bigint;
begin
  if p_channel not in ('in_app','whatsapp') then raise exception 'That channel is not connected yet'; end if;
  select * into t from tenants where id = p_tenant;
  if t.id is null then raise exception 'Tenant not found'; end if;
  if not (t.owner = auth.uid() or has_access(t.owner, 'rent')) then raise exception 'Not allowed'; end if;
  if p_channel = 'in_app' and t.user_id is null then raise exception 'This tenant has not joined the app yet. Send them the app code first.'; end if;
  if p_channel = 'whatsapp' then select coalesce((value->>'whatsapp')::bigint, 0) into fee from app_settings where key = 'message_fees'; end if;
  perform set_config('rx.system', '1', true);
  if fee > 0 then
    select credits into bal from profiles where id = t.owner for update;
    if bal < fee then raise exception 'Not enough credits: this reminder costs % credits', fee; end if;
    update profiles set credits = credits - fee where id = t.owner;
    insert into credit_ledger(user_id,kind,credits,note) values (t.owner,'fee',-fee,'Reminder via '||p_channel||' to '||t.name);
  end if;
  if p_channel = 'in_app' then insert into notifications(user_id,title,body) values (t.user_id,'Rent reminder',left(p_body,500)); end if;
  insert into outbox(owner,tenant_id,channel,body,cost,status) values (t.owner,t.id,p_channel,left(p_body,1000),fee,'sent');
end $$;

-- Free automatic reminders for tenants who joined the app: unpaid rent past its due day, at most one per week.
create or replace function run_rent_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; m text := to_char(current_date,'YYYY-MM'); paid bigint;
begin
  for r in select * from tenants where user_id is not null and rent > 0 and coalesce(due_day,1) <= extract(day from current_date)::int loop
    select coalesce(sum(amount),0) into paid from rent_payments where tenant_id = r.id and month = m;
    if paid < r.rent and not exists (select 1 from outbox where tenant_id = r.id and channel = 'in_app' and created_at > now() - interval '7 days') then
      insert into notifications(user_id,title,body) values (r.user_id,'Rent reminder','Your rent of UGX '||(r.rent - paid)||' for '||m||' is due.');
      insert into outbox(owner,tenant_id,channel,body,cost,status) values (r.owner,r.id,'in_app','Automatic reminder',0,'sent'); n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function run_rent_reminders() from public, anon, authenticated;
-- To run it every morning, enable the pg_cron extension (Database > Extensions) and run:
--   select cron.schedule('rx-rent-reminders', '0 6 * * *', 'select run_rent_reminders()');
-- To test once by hand:  select run_rent_reminders();

-- ===== 3) Provider photos (completes 011) =====
alter table providers add column if not exists photo_url text;
insert into storage.buckets (id, name, public) values ('provider-photos','provider-photos', true) on conflict (id) do nothing;
drop policy if exists "public provider photos" on storage.objects;
create policy "public provider photos" on storage.objects for select using (bucket_id = 'provider-photos');
drop policy if exists "upload own provider photos" on storage.objects;
create policy "upload own provider photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'provider-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own provider photos" on storage.objects;
create policy "delete own provider photos" on storage.objects for delete to authenticated
  using (bucket_id = 'provider-photos' and (storage.foldername(name))[1] = auth.uid()::text);

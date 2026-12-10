-- Rx production schema for Supabase (Postgres). Run in the SQL editor.
create type user_role as enum ('admin','manager','owner','agent','broker','caretaker','tenant','provider','truck_owner','event_host');
create type acct_status as enum ('active','suspended','flagged','pending');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text, phone text unique, district text, role user_role not null default 'tenant',
  status acct_status not null default 'active', country text default 'UG',
  credits bigint not null default 0 check (credits >= 0), workspace_owner uuid references profiles(id),
  created_at timestamptz default now());

create table app_settings (key text primary key, value jsonb not null);   -- credit_price_ugx, rates, fees, broker_approval, message_fees
insert into app_settings values ('credit_price_ugx','1000'),('cashout_fee_pct','2'),('transfer_fee_credits','0'),
 ('rates','{"UGX":1,"USD":0.00027,"KES":0.035,"RWF":0.37}'),('broker_approval','"manual"'),('message_fees','{"sms":1,"email":0,"whatsapp":1}');

create table credit_ledger (id bigserial primary key, user_id uuid references profiles not null, kind text not null,
  credits bigint not null, note text, ref text, created_at timestamptz default now());

create table cashouts (id bigserial primary key, user_id uuid references profiles not null, credits bigint not null,
  currency text not null, amount numeric not null, status text default 'pending', created_at timestamptz default now());

create table broker_applications (id bigserial primary key, user_id uuid references profiles not null, documents jsonb, status text default 'pending', reviewed_by uuid);
create table flags (id bigserial primary key, user_id uuid references profiles not null, reason text, created_by uuid, created_at timestamptz default now());
create table appeals (id bigserial primary key, flag_id bigint references flags, user_id uuid references profiles, message text, status text default 'open');
create table ratings (id bigserial primary key, rater uuid references profiles, ratee uuid references profiles, score int check (score between 1 and 5), comment text, created_at timestamptz default now());
create table listings (id bigserial primary key, owner uuid references profiles, title text, category text, mode text, price bigint, district text, area_sqm numeric,
  lat double precision, lng double precision, status text default 'pending', views int default 0, likes int default 0, created_at timestamptz default now());
create table vehicles (id bigserial primary key, owner uuid references profiles, kind text, plate text, capacity text, district text, status text default 'pending');
create table events (id bigserial primary key, host uuid references profiles, title text, district text, starts_at timestamptz, status text default 'pending');
create table standing_orders (id bigserial primary key, tenant uuid references profiles, landlord uuid references profiles, credits bigint, day_of_month int, discount_pct numeric default 0, active boolean default true);
create table activity (id bigserial primary key, user_id uuid references profiles, action text, target text, created_at timestamptz default now()); -- powers suggestions
create table short_videos (id bigserial primary key, owner uuid references profiles, url text, seconds numeric check (seconds <= 5), likes int default 0);

create or replace function is_admin() returns boolean language sql security definer as
$$ select exists(select 1 from profiles where id = auth.uid() and role in ('admin','manager')) $$;

-- Atomic, race-safe credit transfer. The app calls this, never edits balances directly.
create or replace function transfer_credits(to_phone text, amount bigint) returns void language plpgsql security definer as $$
declare me profiles; them profiles; fee bigint;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  select * into me from profiles where id = auth.uid() for update;
  select * into them from profiles where phone = to_phone for update;
  if them.id is null then raise exception 'No user with that phone'; end if;
  if me.id = them.id then raise exception 'Cannot send to yourself'; end if;
  if me.status = 'suspended' or them.status = 'suspended' then raise exception 'Account suspended'; end if;
  select (value#>>'{}')::bigint into fee from app_settings where key = 'transfer_fee_credits';
  if me.credits < amount + coalesce(fee,0) then raise exception 'Not enough credits'; end if;
  update profiles set credits = credits - amount - coalesce(fee,0) where id = me.id;
  update profiles set credits = credits + amount where id = them.id;
  insert into credit_ledger(user_id,kind,credits,note) values (me.id,'transfer_out',-amount,'To '||coalesce(them.full_name,to_phone)),
    (them.id,'transfer_in',amount,'From '||coalesce(me.full_name,'user'));
end $$;

alter table profiles enable row level security; alter table credit_ledger enable row level security; alter table app_settings enable row level security;
alter table cashouts enable row level security; alter table listings enable row level security; alter table flags enable row level security;
alter table appeals enable row level security; alter table activity enable row level security;
create policy "own profile" on profiles for select using (id = auth.uid() or is_admin());
create policy "admin edits profiles" on profiles for update using (is_admin());
create policy "own ledger" on credit_ledger for select using (user_id = auth.uid() or is_admin());
create policy "read settings" on app_settings for select using (true);
create policy "admin writes settings" on app_settings for all using (is_admin());
create policy "own cashouts" on cashouts for select using (user_id = auth.uid() or is_admin());
create policy "public approved listings" on listings for select using (status = 'approved' or owner = auth.uid() or is_admin());
create policy "owners manage listings" on listings for all using (owner = auth.uid() or is_admin());
create policy "own flags" on flags for select using (user_id = auth.uid() or is_admin());
create policy "own appeals" on appeals for all using (user_id = auth.uid() or is_admin());
create policy "own activity" on activity for all using (user_id = auth.uid() or is_admin());
-- Buying credits and cash-out payouts must be written by a server-side payment webhook (service role), never by the client.

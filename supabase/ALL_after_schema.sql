-- Rx: run AFTER schema.sql. Safe to run more than once. Applies files 002 to 010 in order.

-- ===== 002_auth_and_seed =====
-- Run AFTER schema.sql. Adds listing columns, auto-profile on signup, and sample listings.
alter table listings add column if not exists area text, add column if not exists landmark text, add column if not exists phone text,
  add column if not exists amenities text[] default '{}', add column if not exists blurb text, add column if not exists period text,
  add column if not exists beds int, add column if not exists baths int, add column if not exists verified boolean default false;

-- New signups become a profile. Only safe roles can be self-chosen: admin can NEVER come from the sign-up form.
create or replace function handle_new_user() returns trigger language plpgsql security definer as $$
declare want text := coalesce(new.raw_user_meta_data->>'role','tenant'); mode text;
begin
  if want not in ('tenant','owner','agent','broker','caretaker','provider','truck_owner','event_host') then want := 'tenant'; end if;
  select value#>>'{}' into mode from app_settings where key = 'broker_approval';
  insert into profiles(id, full_name, phone, role, status)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone', want::user_role,
          case when want = 'broker' and mode = 'manual' then 'pending'::acct_status else 'active'::acct_status end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Block users from promoting themselves or editing their own credits/status.
create or replace function protect_profile() returns trigger language plpgsql as $$
begin
  if not is_admin() and current_setting('rx.system', true) is distinct from '1'
     and (new.role <> old.role or new.status <> old.status or new.credits <> old.credits) then
    raise exception 'Not allowed'; end if;
  return new;
end $$;
drop trigger if exists protect_profile_trg on profiles;
create trigger protect_profile_trg before update on profiles for each row execute function protect_profile();
drop policy if exists "edit own profile" on profiles;
create policy "edit own profile" on profiles for update using (id = auth.uid());

do $$ begin if not exists (select 1 from listings) then
insert into listings(title,category,mode,price,period,beds,baths,district,area,landmark,lat,lng,verified,phone,amenities,blurb,status) values
('2-bedroom flat with water tank','Apartment','Rent',900000,'month',2,1,'Kampala','Ntinda','Near Ntinda Shopping Complex',0.3536,32.6122,true,'256700000001','{Water,Power,Security,Parking}','Quiet gated compound with tiled floors.','approved'),
('Plot of land, ready title','Land','Sale',85000000,null,null,null,'Mbarara','Kakoba','Near Kakoba Division offices',-0.6072,30.6545,false,'256700000003','{Power,Water}','50 by 100 ft, freehold title.','approved'),
('Lake-view apartment','Apartment','Rent',1800000,'month',3,2,'Entebbe','Kitoro','Near Botanical Gardens',0.0512,32.4637,true,'256700000005','{Water,Power,Security,Parking}','Balcony with lake view.','approved');
end if; end $$;

-- FIRST ADMIN: create your account in the app, then run this in the Supabase SQL Editor,
-- replacing the email. Do not expose this database-side promotion through the app.
-- do $$
-- declare target_id uuid;
-- begin
--   select id into target_id from auth.users where lower(email) = lower('YOU@example.com') limit 1;
--   if target_id is null then raise exception 'Create an account with this email first'; end if;
--   perform set_config('rx.system', '1', true);
--   update public.profiles set role = 'admin', status = 'active' where id = target_id;
-- end $$;

-- ===== 003_wallet =====
-- Run AFTER 002. Wallet functions, notices, and a TEST-ONLY credit purchase.
create table if not exists notices (id bigserial primary key, text text not null, created_by uuid, created_at timestamptz default now());
alter table notices enable row level security;
drop policy if exists "everyone reads notices" on notices;
create policy "everyone reads notices" on notices for select using (true);
drop policy if exists "admin writes notices" on notices;
create policy "admin writes notices" on notices for insert with check (is_admin());

-- TEST MODE: lets any signed-in user add credits free. Before real launch run:
--   update app_settings set value = 'false' where key = 'demo_payments';
insert into app_settings values ('demo_payments','true') on conflict do nothing;

create or replace function buy_credits_demo(amount bigint) returns void language plpgsql security definer as $$
begin
  if coalesce((select (value#>>'{}')::boolean from app_settings where key='demo_payments'), false) is not true then
    raise exception 'Buying credits needs a real payment'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if (select status from profiles where id = auth.uid()) = 'suspended' then raise exception 'Account suspended'; end if;
  update profiles set credits = credits + amount where id = auth.uid();
  insert into credit_ledger(user_id,kind,credits,note) values (auth.uid(),'buy',amount,'Test purchase');
end $$;

create or replace function request_cashout(amount bigint, cur text) returns void language plpgsql security definer as $$
declare me profiles; price numeric; pct numeric; rate numeric; payout numeric;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if cur not in ('UGX','USD','KES','RWF') then raise exception 'Unsupported currency'; end if;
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

-- ===== 004_landlord =====
-- Run AFTER 003. Landlord tools: properties, tenants, rent payments. Each landlord sees only their own rows.
create table if not exists properties (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  name text not null, district text, landmark text, units int default 1, created_at timestamptz default now());
create table if not exists tenants (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  property_id bigint references properties on delete set null, name text not null, phone text, unit text,
  rent bigint not null default 0, due_day int default 1, created_at timestamptz default now());
create table if not exists rent_payments (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  tenant_id bigint references tenants on delete cascade, amount bigint not null check (amount > 0), method text, txn_id text,
  month text not null, paid_on date default current_date, receipt_no text unique, created_at timestamptz default now());
alter table properties enable row level security; alter table tenants enable row level security; alter table rent_payments enable row level security;
drop policy if exists "own properties" on properties;
create policy "own properties" on properties for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own tenants" on tenants;
create policy "own tenants" on tenants for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own payments" on rent_payments;
create policy "own payments" on rent_payments for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());

-- ===== 005_listing_posting =====
-- Run AFTER 004. Owner listing posting, photo storage, and approval protection.
alter table listings add column if not exists photo_url text;
alter table listings alter column owner set default auth.uid();

-- Non-admins can never publish or verify their own listings.
create or replace function protect_listing() returns trigger language plpgsql as $$
begin
  if not is_admin() then
    if tg_op = 'INSERT' then new.status := 'pending'; new.verified := false;
    else new.status := old.status; new.verified := old.verified; end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_listing_trg on listings;
create trigger protect_listing_trg before insert or update on listings for each row execute function protect_listing();

-- Photo bucket: anyone can view, signed-in users can upload only into their own folder.
insert into storage.buckets (id, name, public) values ('listing-photos','listing-photos', true) on conflict do nothing;
drop policy if exists "photos are public" on storage.objects;
create policy "photos are public" on storage.objects for select using (bucket_id = 'listing-photos');
drop policy if exists "upload own photos" on storage.objects;
create policy "upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own photos" on storage.objects;
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== 006_tenant_access =====
-- Run AFTER 005. Tenants link to their tenancy with a private code from the landlord (a phone number alone is NOT trusted).
alter table tenants add column if not exists user_id uuid references profiles;
alter table tenants add column if not exists invite_code text;
update tenants set invite_code = upper(substr(md5(random()::text || id::text), 1, 6)) where invite_code is null;
create unique index if not exists tenants_invite_code_key on tenants(invite_code);

drop policy if exists "tenant sees own tenancy" on tenants;
create policy "tenant sees own tenancy" on tenants for select using (user_id = auth.uid());
drop policy if exists "tenant sees own payments" on rent_payments;
create policy "tenant sees own payments" on rent_payments for select
  using (exists (select 1 from tenants t where t.id = rent_payments.tenant_id and t.user_id = auth.uid()));
drop policy if exists "tenant sees own property" on properties;
create policy "tenant sees own property" on properties for select
  using (exists (select 1 from tenants t where t.property_id = properties.id and t.user_id = auth.uid()));

create or replace function claim_tenancy(code text) returns bigint language plpgsql security definer as $$
declare tid bigint;
begin
  update tenants set user_id = auth.uid() where invite_code = upper(trim(code)) and user_id is null returning id into tid;
  if tid is null then raise exception 'That code is invalid or already used. Ask your landlord for a new one.'; end if;
  return tid;
end $$;

-- ===== 007_trust =====
-- Run AFTER 006. Ratings, auto-flagging, appeals, broker documents, AND a security fix:
-- schema.sql left several tables without row security. This file locks them.
alter table ratings enable row level security; alter table broker_applications enable row level security;
alter table vehicles enable row level security; alter table events enable row level security;
alter table standing_orders enable row level security; alter table short_videos enable row level security;

drop policy if exists "see my ratings" on ratings;
create policy "see my ratings" on ratings for select using (rater = auth.uid() or ratee = auth.uid() or is_admin());
drop policy if exists "public approved vehicles" on vehicles;
create policy "public approved vehicles" on vehicles for select using (status = 'approved' or owner = auth.uid() or is_admin());
drop policy if exists "owners manage vehicles" on vehicles;
create policy "owners manage vehicles" on vehicles for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "public approved events" on events;
create policy "public approved events" on events for select using (status = 'approved' or host = auth.uid() or is_admin());
drop policy if exists "hosts manage events" on events;
create policy "hosts manage events" on events for all using (host = auth.uid() or is_admin()) with check (host = auth.uid() or is_admin());
drop policy if exists "my standing orders" on standing_orders;
create policy "my standing orders" on standing_orders for all using (tenant = auth.uid() or landlord = auth.uid() or is_admin()) with check (tenant = auth.uid() or landlord = auth.uid() or is_admin());
drop policy if exists "public videos" on short_videos;
create policy "public videos" on short_videos for select using (true);
drop policy if exists "owners manage videos" on short_videos;
create policy "owners manage videos" on short_videos for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());

-- Tighter flags and appeals: users only read their own; admins manage; users appeal through submit_appeal().
drop policy if exists "own appeals" on appeals;
drop policy if exists "read own appeals" on appeals;
create policy "read own appeals" on appeals for select using (user_id = auth.uid() or is_admin());
drop policy if exists "admin handles appeals" on appeals;
create policy "admin handles appeals" on appeals for update using (is_admin());
drop policy if exists "admin manages flags" on flags;
create policy "admin manages flags" on flags for all using (is_admin());

-- Let trusted database functions (not users) change status.
create or replace function protect_profile() returns trigger language plpgsql as $$
begin
  if not is_admin() and current_setting('rx.system', true) is distinct from '1'
     and (new.role <> old.role or new.status <> old.status or new.credits <> old.credits) then
    raise exception 'Not allowed'; end if;
  return new;
end $$;

create or replace view rating_summary as
  select ratee as user_id, round(avg(score)::numeric, 1) as avg_score, count(*) as n from ratings group by ratee;
grant select on rating_summary to authenticated;

-- Only people with a real tenancy together can rate each other. One rating per pair; 3+ ratings averaging under 2 flags the account.
create or replace function rate_user(p_ratee uuid, p_score int, p_comment text) returns void language plpgsql security definer as $$
declare avg_s numeric; cnt int; st acct_status;
begin
  if p_score < 1 or p_score > 5 then raise exception 'Score must be 1 to 5'; end if;
  if p_ratee = auth.uid() then raise exception 'You cannot rate yourself'; end if;
  if not exists (select 1 from tenants t where (t.owner = auth.uid() and t.user_id = p_ratee) or (t.user_id = auth.uid() and t.owner = p_ratee)) then
    raise exception 'You can only rate people you have a tenancy with'; end if;
  delete from ratings where rater = auth.uid() and ratee = p_ratee;
  insert into ratings(rater, ratee, score, comment) values (auth.uid(), p_ratee, p_score, left(p_comment, 500));
  select avg(score), count(*) into avg_s, cnt from ratings where ratee = p_ratee;
  if cnt >= 3 and avg_s < 2 then
    select status into st from profiles where id = p_ratee;
    if st = 'active' then
      perform set_config('rx.system', '1', true);
      update profiles set status = 'flagged' where id = p_ratee;
      insert into flags(user_id, reason) values (p_ratee, 'Automatic: low ratings from '||cnt||' people');
    end if;
  end if;
end $$;

create or replace function submit_appeal(p_message text) returns void language plpgsql security definer as $$
declare st acct_status; fid bigint;
begin
  select status into st from profiles where id = auth.uid();
  if st not in ('flagged','suspended') then raise exception 'Your account is not flagged'; end if;
  if exists (select 1 from appeals where user_id = auth.uid() and status = 'open') then raise exception 'You already have an open appeal'; end if;
  select id into fid from flags where user_id = auth.uid() order by id desc limit 1;
  insert into appeals(flag_id, user_id, message) values (fid, auth.uid(), left(p_message, 1000));
end $$;

-- Broker documents: private bucket, each broker uploads only into their own folder; admins can view.
alter table broker_applications alter column user_id set default auth.uid();
drop policy if exists "own applications" on broker_applications;
create policy "own applications" on broker_applications for select using (user_id = auth.uid() or is_admin());
drop policy if exists "apply as broker" on broker_applications;
create policy "apply as broker" on broker_applications for insert with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "admin reviews applications" on broker_applications;
create policy "admin reviews applications" on broker_applications for update using (is_admin());
insert into storage.buckets (id, name, public) values ('broker-docs','broker-docs', false) on conflict do nothing;
drop policy if exists "upload own broker docs" on storage.objects;
create policy "upload own broker docs" on storage.objects for insert to authenticated
  with check (bucket_id = 'broker-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "view broker docs" on storage.objects;
create policy "view broker docs" on storage.objects for select to authenticated
  using (bucket_id = 'broker-docs' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));

-- ===== 008_providers =====
-- Run AFTER 007. Service providers (trucks, event hosts, plumbers, cleaners, anything), likes, and approval.
create table if not exists providers (
  id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  kind text not null, name text not null, phone text not null, district text not null, detail text,
  lat double precision, lng double precision, status text not null default 'pending', created_at timestamptz default now());
alter table providers enable row level security;
drop policy if exists "public approved providers" on providers;
create policy "public approved providers" on providers for select using (status = 'approved' or owner = auth.uid() or is_admin());
drop policy if exists "owners add providers" on providers;
create policy "owners add providers" on providers for insert with check (owner = auth.uid());
drop policy if exists "owners edit providers" on providers;
create policy "owners edit providers" on providers for update using (owner = auth.uid() or is_admin());
drop policy if exists "owners remove providers" on providers;
create policy "owners remove providers" on providers for delete using (owner = auth.uid() or is_admin());

-- New providers always start pending; only admin can approve.
create or replace function protect_provider() returns trigger language plpgsql as $$
begin
  if not is_admin() then
    if tg_op = 'INSERT' then new.status := 'pending'; else new.status := old.status; end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_provider_trg on providers;
create trigger protect_provider_trg before insert or update on providers for each row execute function protect_provider();

create table if not exists provider_likes (
  user_id uuid not null default auth.uid() references profiles, provider_id bigint not null references providers on delete cascade,
  primary key (user_id, provider_id));
alter table provider_likes enable row level security;
drop policy if exists "see my likes" on provider_likes;
create policy "see my likes" on provider_likes for select using (user_id = auth.uid());
drop policy if exists "like" on provider_likes;
create policy "like" on provider_likes for insert with check (user_id = auth.uid());
drop policy if exists "unlike" on provider_likes;
create policy "unlike" on provider_likes for delete using (user_id = auth.uid());

create or replace view provider_like_counts as select provider_id, count(*)::int as n from provider_likes group by provider_id;
grant select on provider_like_counts to anon, authenticated;

-- ===== 009_finance =====
-- Run AFTER 008. Expenses, maintenance, and lease end dates. Each landlord sees only their own rows.
alter table tenants add column if not exists lease_end date;
create table if not exists expenses (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  property_id bigint references properties on delete set null, category text not null, amount bigint not null check (amount > 0),
  note text, spent_on date not null default current_date, created_at timestamptz default now());
create table if not exists maintenance (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  property_id bigint references properties on delete set null, unit text, title text not null,
  status text not null default 'open' check (status in ('open','in_progress','done')), cost bigint default 0, created_at timestamptz default now());
alter table expenses enable row level security; alter table maintenance enable row level security;
drop policy if exists "own expenses" on expenses;
create policy "own expenses" on expenses for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own maintenance" on maintenance;
create policy "own maintenance" on maintenance for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());

-- ===== 010_fix_signup =====
-- Fixes "Database error saving new user". Run any time after 002. Safe to run twice.
-- Cause: the signup trigger ran without a fixed search_path, so it could not find the "profiles" table.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare want text := coalesce(new.raw_user_meta_data->>'role','tenant'); approval text;
begin
  if want not in ('tenant','owner','agent','broker','caretaker','provider','truck_owner','event_host') then want := 'tenant'; end if;
  select value#>>'{}' into approval from public.app_settings where key = 'broker_approval';
  insert into public.profiles(id, full_name, phone, role, status)
  values (new.id, new.raw_user_meta_data->>'full_name', nullif(new.raw_user_meta_data->>'phone',''), want::public.user_role,
          case when want = 'broker' and approval = 'manual' then 'pending'::public.acct_status else 'active'::public.acct_status end);
  return new;
end $$;

-- Same hardening for every other trusted function (skips any you have not created yet).
do $$ declare f text; begin
  foreach f in array array['public.is_admin()','public.transfer_credits(text,bigint)','public.buy_credits_demo(bigint)',
    'public.request_cashout(bigint,text)','public.rate_user(uuid,int,text)','public.submit_appeal(text)','public.claim_tenancy(text)'] loop
    begin execute 'alter function ' || f || ' set search_path = public'; exception when undefined_function then null; end;
  end loop;
end $$;

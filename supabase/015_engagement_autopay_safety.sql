-- Run in a NEW query tab, after 014. Safe to re-run. Contains:
--  1) Listing views, likes, enquiries      2) Rent paid with credits, tenant discounts, standing orders
--  3) Brute-force limits on invite codes   4) Account deletion

-- ===== 1) Engagement =====
alter table listings add column if not exists enquiries int not null default 0;
update listings set views = 0 where views is null; update listings set likes = 0 where likes is null;
create table if not exists listing_likes (user_id uuid not null default auth.uid() references profiles on delete cascade,
  listing_id bigint not null references listings on delete cascade, primary key (user_id, listing_id));
alter table listing_likes enable row level security;
drop policy if exists "see my likes" on listing_likes; create policy "see my likes" on listing_likes for select using (user_id = auth.uid());
drop policy if exists "like a listing" on listing_likes; create policy "like a listing" on listing_likes for insert with check (user_id = auth.uid());
drop policy if exists "unlike a listing" on listing_likes; create policy "unlike a listing" on listing_likes for delete using (user_id = auth.uid());

create or replace function sync_listing_likes() returns trigger language plpgsql security definer set search_path = public as $$
declare lid bigint := coalesce(new.listing_id, old.listing_id);
begin
  update listings set likes = (select count(*) from listing_likes where listing_id = lid) where id = lid;
  return null;
end $$;
drop trigger if exists listing_likes_sync on listing_likes;
create trigger listing_likes_sync after insert or delete on listing_likes for each row execute function sync_listing_likes();

create or replace function record_view(p_listing bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update listings set views = views + 1 where id = p_listing and status = 'approved';
  if auth.uid() is not null then insert into activity(user_id, action, target) values (auth.uid(), 'view', p_listing::text); end if;
end $$;
create or replace function record_enquiry(p_listing bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update listings set enquiries = enquiries + 1 where id = p_listing and status = 'approved';
  if auth.uid() is not null then insert into activity(user_id, action, target) values (auth.uid(), 'enquiry', p_listing::text); end if;
end $$;
grant execute on function record_view(bigint), record_enquiry(bigint) to anon, authenticated;

-- ===== 2) Rent with credits, discounts, standing orders =====
alter table tenants add column if not exists discount_pct numeric not null default 0 check (discount_pct between 0 and 100);
alter table tenants add column if not exists autopay boolean not null default false;

create or replace function _pay_rent(p_tenant bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare t tenants; price numeric; target bigint; paid bigint; due bigint; cr bigint; payer profiles; lord profiles; m text := to_char(current_date, 'YYYY-MM');
begin
  select * into t from tenants where id = p_tenant;
  if t.id is null or t.user_id is null then raise exception 'Tenancy not found'; end if;
  select (value#>>'{}')::numeric into price from app_settings where key = 'credit_price_ugx';
  target := round(t.rent * (1 - t.discount_pct / 100));
  select coalesce(sum(amount), 0) into paid from rent_payments where tenant_id = t.id and month = m;
  due := target - paid;
  if due <= 0 then raise exception 'This month is already paid'; end if;
  cr := ceil(due / price);
  perform set_config('rx.system', '1', true);
  perform 1 from profiles where id in (t.user_id, t.owner) order by id for update;
  select * into payer from profiles where id = t.user_id; select * into lord from profiles where id = t.owner;
  if payer.status = 'suspended' or lord.status = 'suspended' then raise exception 'Account suspended'; end if;
  if payer.credits < cr then raise exception 'Not enough credits: you need % credits', cr; end if;
  update profiles set credits = credits - cr where id = payer.id;
  update profiles set credits = credits + cr where id = lord.id;
  insert into credit_ledger(user_id, kind, credits, note) values
    (payer.id, 'transfer_out', -cr, 'Rent ' || m || ' to ' || coalesce(lord.full_name, 'landlord')),
    (lord.id, 'transfer_in', cr, 'Rent ' || m || ' from ' || coalesce(payer.full_name, t.name));
  insert into rent_payments(owner, tenant_id, amount, method, txn_id, month, paid_on, receipt_no)
  values (t.owner, t.id, due, 'Rx credits', 'credits:' || cr, m, current_date, 'RX-' || to_char(current_date, 'YYYYMM') || '-' || upper(substr(md5(random()::text), 1, 4)));
  return cr;
end $$;
revoke all on function _pay_rent(bigint) from public, anon, authenticated;

create or replace function pay_rent_with_credits(p_tenant bigint) returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from tenants where id = p_tenant and user_id = auth.uid()) then raise exception 'Not your tenancy'; end if;
  return _pay_rent(p_tenant);
end $$;

create or replace function set_autopay(p_tenant bigint, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  update tenants set autopay = p_on where id = p_tenant and user_id = auth.uid();
  if not found then raise exception 'Not your tenancy'; end if;
end $$;

-- Daily job: pays rent from credits for tenants with auto-pay on, once their due day arrives.
create or replace function run_standing_orders() returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select * from tenants where autopay and user_id is not null and rent > 0 and coalesce(due_day, 1) <= extract(day from current_date)::int loop
    begin
      perform _pay_rent(r.id); n := n + 1;
      insert into notifications(user_id, title, body) values (r.user_id, 'Rent paid', 'Your auto-pay rent was paid with credits.');
    exception when others then
      if sqlerrm like 'Not enough credits%' and not exists (select 1 from notifications where user_id = r.user_id and title = 'Auto-pay failed' and created_at > now() - interval '3 days') then
        insert into notifications(user_id, title, body) values (r.user_id, 'Auto-pay failed', sqlerrm);
      end if;
    end;
  end loop;
  return n;
end $$;
revoke all on function run_standing_orders() from public, anon, authenticated;
-- Schedule (needs the pg_cron extension):  select cron.schedule('rx-standing-orders', '30 6 * * *', 'select run_standing_orders()');
-- Test once by hand:  select run_standing_orders();

-- ===== 3) Invite-code brute-force limits (wrong guesses are logged; 8 per hour allowed) =====
create table if not exists claim_attempts (user_id uuid not null, at timestamptz not null default now());
alter table claim_attempts enable row level security;
drop function if exists claim_tenancy(text);
create or replace function claim_tenancy(code text) returns bigint language plpgsql security definer set search_path = public as $$
declare tid bigint;
begin
  if (select count(*) from claim_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 8 then raise exception 'Too many wrong codes. Try again in an hour.'; end if;
  update tenants set user_id = auth.uid() where invite_code = upper(trim(code)) and user_id is null returning id into tid;
  if tid is null then insert into claim_attempts(user_id) values (auth.uid()); end if;
  return tid;
end $$;
drop function if exists claim_membership(text);
create or replace function claim_membership(p_code text) returns boolean language plpgsql security definer set search_path = public as $$
declare mid bigint;
begin
  if (select count(*) from claim_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 8 then raise exception 'Too many wrong codes. Try again in an hour.'; end if;
  update workspace_members set member = auth.uid(), status = 'active' where invite_code = upper(trim(p_code)) and member is null and status = 'invited' and owner <> auth.uid() returning id into mid;
  if mid is null then insert into claim_attempts(user_id) values (auth.uid()); end if;
  return mid is not null;
end $$;

-- ===== 4) Account deletion =====
create or replace function delete_my_account() returns text language plpgsql security definer set search_path = public as $$
declare c bigint;
begin
  select credits into c from profiles where id = auth.uid();
  if coalesce(c, 0) > 0 then return 'You still have ' || c || ' credits. Cash them out or send them first.'; end if;
  begin
    delete from auth.users where id = auth.uid();
    return 'deleted';
  exception when foreign_key_violation then
    return 'Your account has business records (properties, tenants, payments). Contact Rx support to remove it.';
  end;
end $$;

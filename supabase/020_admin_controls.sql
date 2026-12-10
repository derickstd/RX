-- Run after 019_referrals.sql. Platform role features and administration RPCs.

create table if not exists public.role_feature_permissions (
  role public.user_role not null,
  feature text not null check (feature in (
    'post_listing', 'property_management', 'tenant_portal', 'broker_portal',
    'publish_service', 'wallet', 'insights', 'staff_access'
  )),
  enabled boolean not null default false,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key (role, feature)
);

insert into public.role_feature_permissions (role, feature, enabled)
select roles.role, features.feature, roles.role = any(features.default_roles)
from unnest(enum_range(null::public.user_role)) as roles(role)
cross join (values
  ('post_listing', array['admin','manager','owner','agent','broker','event_host']::public.user_role[]),
  ('property_management', array['admin','manager','owner','agent','caretaker']::public.user_role[]),
  ('tenant_portal', array['tenant']::public.user_role[]),
  ('broker_portal', array['broker']::public.user_role[]),
  ('publish_service', array['admin','manager','provider','truck_owner','event_host']::public.user_role[]),
  ('wallet', enum_range(null::public.user_role)),
  ('insights', array['admin','manager','owner']::public.user_role[]),
  ('staff_access', array['admin','manager','owner']::public.user_role[])
) as features(feature, default_roles)
on conflict (role, feature) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active' and role in ('admin','manager')
  )
$$;

alter table public.role_feature_permissions enable row level security;
revoke all on public.role_feature_permissions from anon, authenticated;

create or replace function public.has_role_feature(p_feature text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'active'
      and (
        p.role in ('admin', 'manager')
        or exists (
          select 1 from public.role_feature_permissions r
          where r.role = p.role and r.feature = p_feature and r.enabled
        )
      )
  )
$$;

create or replace function public.my_enabled_features()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct r.feature order by r.feature), '{}'::text[])
  from public.role_feature_permissions r
  join public.profiles p on p.role = r.role
  where p.id = auth.uid()
    and p.status = 'active'
    and r.enabled
$$;

drop policy if exists "owner manages members" on public.workspace_members;
create policy "owner manages members" on public.workspace_members
  for all to authenticated
  using ((owner = auth.uid() and public.has_role_feature('staff_access')) or public.is_admin())
  with check ((owner = auth.uid() and public.has_role_feature('staff_access')) or public.is_admin());

create or replace function public.admin_role_feature_matrix()
returns table (role_name public.user_role, feature text, enabled boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  return query
    select r.role, r.feature, r.enabled
    from public.role_feature_permissions r
    order by r.role, r.feature;
end
$$;

create or replace function public.admin_set_role_features(p_role public.user_role, p_permissions jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_features constant text[] := array[
    'post_listing', 'property_management', 'tenant_portal', 'broker_portal',
    'publish_service', 'wallet', 'insights', 'staff_access'
  ];
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_role in ('admin', 'manager') then raise exception 'Elevated roles have fixed access'; end if;
  if jsonb_typeof(p_permissions) is distinct from 'object' then raise exception 'Permissions must be an object'; end if;
  if exists (
    select 1 from jsonb_each(p_permissions) as item(feature, value)
    where not (item.feature = any(allowed_features))
       or jsonb_typeof(item.value) is distinct from 'boolean'
  ) then raise exception 'Invalid feature permission'; end if;

  update public.role_feature_permissions r
  set enabled = coalesce((p_permissions ->> r.feature)::boolean, false),
      updated_by = auth.uid(),
      updated_at = now()
  where r.role = p_role;
end
$$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.user_role)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role public.user_role;
  actor_status public.acct_status;
  previous_role public.user_role;
  admin_count integer;
begin
  select role, status into actor_role, actor_status from public.profiles where id = auth.uid();
  if actor_role is distinct from 'admin' or actor_status is distinct from 'active' then
    raise exception 'Only an active administrator can change account roles';
  end if;
  if p_user_id = auth.uid() then raise exception 'You cannot change your own role'; end if;
  select role into previous_role from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found'; end if;
  if previous_role = 'admin' and p_role <> 'admin' then
    select count(*) into admin_count from public.profiles where role = 'admin' and status = 'active';
    if admin_count <= 1 then raise exception 'The last active administrator cannot be demoted'; end if;
  end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set role = p_role where id = p_user_id;
end
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status public.acct_status)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_role public.user_role;
  active_admins integer;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_user_id = auth.uid() then raise exception 'You cannot change your own account status'; end if;
  select role into target_role from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found'; end if;
  if target_role = 'admin' and p_status <> 'active' then
    select count(*) into active_admins from public.profiles where role = 'admin' and status = 'active';
    if active_admins <= 1 then raise exception 'The last active administrator cannot be disabled'; end if;
  end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set status = p_status where id = p_user_id;
end
$$;

create or replace function public.admin_adjust_credits(p_user_id uuid, p_delta bigint, p_reason text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  balance bigint;
  next_balance numeric;
  reason text := left(trim(coalesce(p_reason, '')), 250);
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_delta = 0 then raise exception 'Enter a non-zero credit adjustment'; end if;
  if reason = '' then raise exception 'Enter a reason for the adjustment'; end if;
  select credits into balance from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found'; end if;
  next_balance := balance::numeric + p_delta::numeric;
  if next_balance < 0 then raise exception 'Adjustment would make the balance negative'; end if;
  if next_balance > 9223372036854775807 then raise exception 'Adjustment exceeds the maximum balance'; end if;

  perform set_config('rx.system', '1', true);
  update public.profiles set credits = next_balance::bigint where id = p_user_id;
  insert into public.credit_ledger (user_id, kind, credits, note, ref)
  values (p_user_id, 'admin_adjustment', p_delta, reason, auth.uid()::text);
  return next_balance::bigint;
end
$$;

create or replace function public.admin_workspace_members()
returns table (
  workspace_id bigint, owner_id uuid, owner_name text, member_id uuid,
  member_name text, label text, role_name text, permissions text[],
  invite_code text, status text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  return query
    select m.id, m.owner, owner_profile.full_name, m.member, member_profile.full_name,
           m.label, m.role_name, m.permissions, m.invite_code, m.status
    from public.workspace_members m
    join public.profiles owner_profile on owner_profile.id = m.owner
    left join public.profiles member_profile on member_profile.id = m.member
    order by m.id desc;
end
$$;

create or replace function public.admin_update_workspace_member(
  p_workspace_id bigint, p_role_name text, p_permissions text[], p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_sections constant text[] := array['properties','tenants','rent','expenses','repairs','payroll','commissions'];
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('invited','active','revoked') then raise exception 'Invalid workspace status'; end if;
  if coalesce(p_role_name, '') = '' or length(p_role_name) > 80 then raise exception 'Invalid workspace role'; end if;
  if p_permissions is null or not (p_permissions <@ allowed_sections) then raise exception 'Invalid workspace permissions'; end if;
  update public.workspace_members
  set role_name = p_role_name, permissions = p_permissions, status = p_status
  where id = p_workspace_id;
  if not found then raise exception 'Workspace membership not found'; end if;
end
$$;

alter table public.flags
  add column if not exists status text not null default 'open',
  add column if not exists admin_note text,
  add column if not exists resolved_by uuid references public.profiles(id),
  add column if not exists resolved_at timestamptz;

alter table public.appeals
  add column if not exists admin_note text,
  add column if not exists reviewed_by uuid references public.profiles(id),
  add column if not exists reviewed_at timestamptz;

create or replace function public.admin_resolve_flag(p_flag_id bigint, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('open','reviewing','resolved','dismissed') then raise exception 'Invalid report status'; end if;
  update public.flags
  set status = p_status, admin_note = left(trim(coalesce(p_note, '')), 500),
      resolved_by = auth.uid(),
      resolved_at = case when p_status in ('resolved','dismissed') then now() else null end
  where id = p_flag_id;
  if not found then raise exception 'Report not found'; end if;
end
$$;

create or replace function public.admin_review_appeal(p_appeal_id bigint, p_decision text, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
  current_status text;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid appeal decision'; end if;
  select user_id, status into target_user, current_status
  from public.appeals where id = p_appeal_id for update;
  if not found then raise exception 'Appeal not found'; end if;
  if current_status <> 'open' then raise exception 'This appeal has already been reviewed'; end if;
  update public.appeals
  set status = p_decision, admin_note = left(trim(coalesce(p_note, '')), 500),
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_appeal_id;
  if p_decision = 'approved' then
    perform set_config('rx.system', '1', true);
    update public.profiles set status = 'active' where id = target_user and status in ('flagged','suspended');
  end if;
end
$$;

create or replace function public.admin_review_cashout(p_cashout_id bigint, p_decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user uuid;
  credit_amount bigint;
  current_status text;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_decision not in ('paid','rejected') then raise exception 'Invalid payout decision'; end if;
  select user_id, credits, status into target_user, credit_amount, current_status
  from public.cashouts where id = p_cashout_id for update;
  if not found then raise exception 'Payout request not found'; end if;
  if current_status <> 'pending' then raise exception 'This payout has already been reviewed'; end if;
  update public.cashouts set status = p_decision where id = p_cashout_id;
  if p_decision = 'rejected' then
    perform set_config('rx.system', '1', true);
    update public.profiles set credits = credits + credit_amount where id = target_user;
    insert into public.credit_ledger (user_id, kind, credits, note, ref)
    values (target_user, 'cashout_refund', credit_amount, 'Rejected cash-out refund', p_cashout_id::text);
  end if;
end
$$;

-- Admins can inspect membership data through the RPC; direct table access remains RLS-controlled.
drop policy if exists "role permissions admin read" on public.role_feature_permissions;
create policy "role permissions admin read" on public.role_feature_permissions
  for select to authenticated using (public.is_admin());
grant execute on function public.has_role_feature(text) to anon, authenticated;
grant execute on function public.my_enabled_features() to authenticated;

revoke all on function public.admin_role_feature_matrix() from public, anon;
revoke all on function public.admin_set_role_features(public.user_role, jsonb) from public, anon;
revoke all on function public.admin_set_user_role(uuid, public.user_role) from public, anon;
revoke all on function public.admin_set_user_status(uuid, public.acct_status) from public, anon;
revoke all on function public.admin_adjust_credits(uuid, bigint, text) from public, anon;
revoke all on function public.admin_workspace_members() from public, anon;
revoke all on function public.admin_update_workspace_member(bigint, text, text[], text) from public, anon;
revoke all on function public.admin_resolve_flag(bigint, text, text) from public, anon;
revoke all on function public.admin_review_appeal(bigint, text, text) from public, anon;
revoke all on function public.admin_review_cashout(bigint, text) from public, anon;
grant execute on function public.admin_role_feature_matrix() to authenticated;
grant execute on function public.admin_set_role_features(public.user_role, jsonb) to authenticated;
grant execute on function public.admin_set_user_role(uuid, public.user_role) to authenticated;
grant execute on function public.admin_set_user_status(uuid, public.acct_status) to authenticated;
grant execute on function public.admin_adjust_credits(uuid, bigint, text) to authenticated;
grant execute on function public.admin_workspace_members() to authenticated;
grant execute on function public.admin_update_workspace_member(bigint, text, text[], text) to authenticated;
grant execute on function public.admin_resolve_flag(bigint, text, text) to authenticated;
grant execute on function public.admin_review_appeal(bigint, text, text) to authenticated;
grant execute on function public.admin_review_cashout(bigint, text) to authenticated;

-- Feature gates apply to database writes as well as front-end routes.
drop policy if exists "owners manage listings" on public.listings;
create policy "owners add permitted listings" on public.listings
  for insert to authenticated
  with check ((owner = auth.uid() and public.has_role_feature('post_listing')) or public.is_admin());
create policy "owners update listings" on public.listings
  for update to authenticated
  using (owner = auth.uid() or public.is_admin())
  with check (owner = auth.uid() or public.is_admin());
create policy "owners delete listings" on public.listings
  for delete to authenticated
  using (owner = auth.uid() or public.is_admin());

drop policy if exists "owners add providers" on public.providers;
create policy "owners add permitted providers" on public.providers
  for insert to authenticated
  with check ((owner = auth.uid() and public.has_role_feature('publish_service')) or public.is_admin());
drop policy if exists "owners edit providers" on public.providers;
create policy "owners edit permitted providers" on public.providers
  for update to authenticated
  using ((owner = auth.uid() and public.has_role_feature('publish_service')) or public.is_admin())
  with check ((owner = auth.uid() and public.has_role_feature('publish_service')) or public.is_admin());
drop policy if exists "owners remove providers" on public.providers;
create policy "owners remove permitted providers" on public.providers
  for delete to authenticated
  using ((owner = auth.uid() and public.has_role_feature('publish_service')) or public.is_admin());

drop policy if exists "own applications" on public.broker_applications;
create policy "own permitted applications" on public.broker_applications
  for select to authenticated
  using ((user_id = auth.uid() and public.has_role_feature('broker_portal')) or public.is_admin());
drop policy if exists "apply as broker" on public.broker_applications;
create policy "apply as permitted broker" on public.broker_applications
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and public.has_role_feature('broker_portal'));
drop policy if exists "upload own broker docs" on storage.objects;
create policy "upload permitted broker docs" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'broker-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.has_role_feature('broker_portal')
  );
drop policy if exists "view broker docs" on storage.objects;
create policy "view permitted broker docs" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'broker-docs'
    and (
      ((storage.foldername(name))[1] = auth.uid()::text and public.has_role_feature('broker_portal'))
      or public.is_admin()
    )
  );

do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('properties','own properties','properties'),
      ('tenants','own tenants','tenants'),
      ('rent_payments','own payments','rent'),
      ('expenses','own expenses','expenses'),
      ('maintenance','own maintenance','repairs'),
      ('staff','own staff','payroll'),
      ('payslips','own payslips','payroll'),
      ('commissions','own commissions','commissions'),
      ('payroll_settings','own payroll settings','payroll')
    ) as t(table_name, owner_policy, section_name)
  loop
    execute format('drop policy if exists %I on public.%I', item.owner_policy, item.table_name);
    execute format('drop policy if exists %I on public.%I', 'workspace ' || item.table_name, item.table_name);
    execute format(
      'create policy %I on public.%I for all using (public.is_admin() or ((owner = auth.uid() or public.has_access(owner, %L)) and public.has_role_feature(''property_management''))) with check (public.is_admin() or ((owner = auth.uid() or public.has_access(owner, %L)) and public.has_role_feature(''property_management'')))',
      'admin feature gate ' || item.table_name, item.table_name, item.section_name, item.section_name
    );
  end loop;
end
$$;

drop policy if exists "tenant sees own tenancy" on public.tenants;
create policy "tenant feature sees own tenancy" on public.tenants
  for select to authenticated
  using (user_id = auth.uid() and public.has_role_feature('tenant_portal'));
drop policy if exists "tenant sees own payments" on public.rent_payments;
create policy "tenant feature sees own payments" on public.rent_payments
  for select to authenticated
  using (
    public.has_role_feature('tenant_portal')
    and exists (select 1 from public.tenants t where t.id = rent_payments.tenant_id and t.user_id = auth.uid())
  );
drop policy if exists "tenant sees own property" on public.properties;
create policy "tenant feature sees own property" on public.properties
  for select to authenticated
  using (
    public.has_role_feature('tenant_portal')
    and exists (select 1 from public.tenants t where t.property_id = properties.id and t.user_id = auth.uid())
  );

-- Restrict credit RPCs so a disabled wallet feature cannot be bypassed with a direct API call.
create or replace function public.buy_credits_demo(amount bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role_feature('wallet') then raise exception 'Wallet access is disabled for this account'; end if;
  if coalesce((select (value#>>'{}')::boolean from public.app_settings where key='demo_payments'), false) is not true then
    raise exception 'Buying credits needs a real payment';
  end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if (select status from public.profiles where id = auth.uid()) = 'suspended' then raise exception 'Account suspended'; end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits + amount where id = auth.uid();
  insert into public.credit_ledger(user_id,kind,credits,note) values (auth.uid(),'buy',amount,'Test purchase');
end
$$;

create or replace function public.request_cashout(amount bigint, cur text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; price numeric; pct numeric; rate numeric; payout numeric;
begin
  if not public.has_role_feature('wallet') then raise exception 'Wallet access is disabled for this account'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if cur not in ('UGX','USD','KES','RWF') then raise exception 'Unsupported currency'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  if me.status = 'suspended' then raise exception 'Account suspended'; end if;
  if me.credits < amount then raise exception 'Not enough credits'; end if;
  select (value#>>'{}')::numeric into price from public.app_settings where key='credit_price_ugx';
  select (value#>>'{}')::numeric into pct from public.app_settings where key='cashout_fee_pct';
  select (value->>cur)::numeric into rate from public.app_settings where key='rates';
  payout := floor(amount * price * (1 - pct/100) * rate * 100) / 100;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits - amount where id = me.id;
  insert into public.cashouts(user_id,credits,currency,amount) values (me.id,amount,cur,payout);
  insert into public.credit_ledger(user_id,kind,credits,note)
  values (me.id,'cashout',-amount,'Cash out '||trim_scale(payout)::text||' '||cur||' (pending payout)');
end
$$;

create or replace function public.transfer_credits(to_wallet_address text, amount bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; them public.profiles; recipient_id uuid; fee bigint;
begin
  if not public.has_role_feature('wallet') then raise exception 'Wallet access is disabled for this account'; end if;
  if auth.uid() is null then raise exception 'Sign in to send credits'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  select id into recipient_id from public.profiles
  where wallet_address = upper(trim(coalesce(to_wallet_address, '')));
  if recipient_id is null then raise exception 'No Rx wallet has that address'; end if;
  if recipient_id = auth.uid() then raise exception 'Cannot send credits to yourself'; end if;
  perform 1 from public.profiles where id in (auth.uid(), recipient_id) order by id for update;
  select * into me from public.profiles where id = auth.uid();
  select * into them from public.profiles where id = recipient_id;
  if me.status = 'suspended' or them.status = 'suspended' then raise exception 'Account suspended'; end if;
  select (value#>>'{}')::bigint into fee from public.app_settings where key = 'transfer_fee_credits';
  if me.credits < amount + coalesce(fee, 0) then raise exception 'Not enough credits'; end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits - amount - coalesce(fee, 0) where id = me.id;
  update public.profiles set credits = credits + amount where id = them.id;
  insert into public.credit_ledger(user_id, kind, credits, note) values
    (me.id, 'transfer_out', -amount, 'To ' || them.wallet_address),
    (them.id, 'transfer_in', amount, 'From ' || me.wallet_address);
end
$$;

create or replace function public.pay_rent_with_credits(p_tenant bigint)
returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role_feature('wallet') or not public.has_role_feature('tenant_portal') then
    raise exception 'Wallet access is disabled for this account';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant and user_id = auth.uid()) then
    raise exception 'Not your tenancy';
  end if;
  return public._pay_rent(p_tenant);
end
$$;

revoke all on function public.admin_role_feature_matrix() from public, anon;
notify pgrst, 'reload schema';

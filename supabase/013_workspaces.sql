-- Run after 012_wallet_profile_guard.sql and 012_payroll.sql. Staff workspaces: owners invite employees and choose which sections they can use. Safe to re-run.
create table if not exists workspace_members (
  id bigserial primary key, owner uuid not null references profiles default auth.uid(), member uuid references profiles,
  label text, role_name text not null, permissions text[] not null default '{}',
  invite_code text unique not null default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  status text not null default 'invited', created_at timestamptz default now());
alter table workspace_members enable row level security;
drop policy if exists "owner manages members" on workspace_members;
create policy "owner manages members" on workspace_members for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "member sees own membership" on workspace_members;
create policy "member sees own membership" on workspace_members for select using (member = auth.uid());

create or replace function has_access(p_owner uuid, p_section text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.owner = p_owner and m.member = auth.uid() and m.status = 'active' and p_section = any(m.permissions)) $$;

do $$
begin
  if to_regprocedure('public.claim_membership(text)') is null then
    execute $function$
      create function public.claim_membership(p_code text)
      returns void
      language plpgsql
      security definer
      set search_path = public
      as $body$
      declare mid bigint;
      begin
        update workspace_members set member = auth.uid(), status = 'active'
         where invite_code = upper(trim(p_code)) and member is null and status = 'invited' and owner <> auth.uid() returning id into mid;
        if mid is null then raise exception 'That code is invalid, already used, or your own. Ask the owner for a new one.'; end if;
      end
      $body$
    $function$;
  end if;
end
$$;

create or replace function my_workspaces() returns table (owner uuid, owner_name text, role_name text, permissions text[])
language sql stable security definer set search_path = public as $$
  select m.owner, p.full_name, m.role_name, m.permissions from workspace_members m join profiles p on p.id = m.owner
  where m.member = auth.uid() and m.status = 'active' $$;

-- Business data is now readable/writable by the owner, admins, and employees granted that section.
do $$ declare r record; begin
  for r in select * from (values ('properties','own properties','properties'), ('tenants','own tenants','tenants'), ('rent_payments','own payments','rent'),
    ('expenses','own expenses','expenses'), ('maintenance','own maintenance','repairs'), ('staff','own staff','payroll'), ('payslips','own payslips','payroll'),
    ('commissions','own commissions','commissions'), ('payroll_settings','own payroll settings','payroll')) as t(tbl, old, sec) loop
    execute format('drop policy if exists %I on %I', r.old, r.tbl);
    execute format('drop policy if exists %I on %I', 'workspace ' || r.tbl, r.tbl);
    execute format('create policy %I on %I for all using (owner = auth.uid() or is_admin() or has_access(owner, %L)) with check (owner = auth.uid() or is_admin() or has_access(owner, %L))',
      'workspace ' || r.tbl, r.tbl, r.sec, r.sec);
  end loop;
end $$;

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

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

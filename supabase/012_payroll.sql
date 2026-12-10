-- Run after 012_wallet_profile_guard.sql and before 013_workspaces.sql. Safe to re-run.
create table if not exists staff (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  name text not null, phone text, job_title text, base_salary bigint not null check (base_salary > 0), allowance bigint not null default 0,
  active boolean not null default true, created_at timestamptz default now());
create table if not exists payslips (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  staff_id bigint references staff on delete cascade, staff_name text, month text not null, gross bigint not null,
  nssf_employee bigint not null, nssf_employer bigint not null, paye bigint not null, net bigint not null,
  paid boolean not null default false, paid_on date, created_at timestamptz default now(), unique (staff_id, month));
create table if not exists commissions (id bigserial primary key, owner uuid references profiles not null default auth.uid(),
  agent_name text not null, agent_phone text, basis text, deal_amount bigint not null default 0, rate_type text not null default 'percent',
  rate numeric not null, amount bigint not null check (amount > 0), status text not null default 'payable', note text, paid_on date, created_at timestamptz default now());
create table if not exists payroll_settings (id bigserial primary key, owner uuid unique references profiles not null default auth.uid(), config jsonb not null);
alter table staff enable row level security; alter table payslips enable row level security;
alter table commissions enable row level security; alter table payroll_settings enable row level security;
drop policy if exists "own staff" on staff; create policy "own staff" on staff for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own payslips" on payslips; create policy "own payslips" on payslips for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own commissions" on commissions; create policy "own commissions" on commissions for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "own payroll settings" on payroll_settings; create policy "own payroll settings" on payroll_settings for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());

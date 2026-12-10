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

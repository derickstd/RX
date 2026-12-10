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

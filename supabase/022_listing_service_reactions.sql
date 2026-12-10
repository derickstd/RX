-- Run after 021_in_app_messaging.sql. Adds one reversible reaction per account
-- to approved property and service listings. Safe to re-run.

alter table public.listings
  add column if not exists dislikes integer not null default 0;

create table if not exists public.listing_dislikes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  listing_id bigint not null references public.listings(id) on delete cascade,
  primary key (user_id, listing_id)
);

create table if not exists public.provider_dislikes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider_id bigint not null references public.providers(id) on delete cascade,
  primary key (user_id, provider_id)
);

create index if not exists listing_likes_target_idx on public.listing_likes (listing_id);
create index if not exists listing_dislikes_target_idx on public.listing_dislikes (listing_id);
create index if not exists provider_likes_target_idx on public.provider_likes (provider_id);
create index if not exists provider_dislikes_target_idx on public.provider_dislikes (provider_id);

alter table public.listing_likes enable row level security;
alter table public.listing_dislikes enable row level security;
alter table public.provider_likes enable row level security;
alter table public.provider_dislikes enable row level security;

drop policy if exists "read own listing likes" on public.listing_likes;
drop policy if exists "see my likes" on public.listing_likes;
drop policy if exists "like a listing" on public.listing_likes;
drop policy if exists "unlike a listing" on public.listing_likes;
create policy "read own listing likes" on public.listing_likes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "read own listing dislikes" on public.listing_dislikes;
create policy "read own listing dislikes" on public.listing_dislikes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "read own provider likes" on public.provider_likes;
drop policy if exists "see my likes" on public.provider_likes;
drop policy if exists "like" on public.provider_likes;
drop policy if exists "unlike" on public.provider_likes;
create policy "read own provider likes" on public.provider_likes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "read own provider dislikes" on public.provider_dislikes;
create policy "read own provider dislikes" on public.provider_dislikes
  for select to authenticated using (user_id = auth.uid());

revoke all on public.listing_likes, public.listing_dislikes,
  public.provider_likes, public.provider_dislikes from anon, authenticated;
grant select on public.listing_likes, public.listing_dislikes,
  public.provider_likes, public.provider_dislikes to authenticated;

create or replace function public.sync_listing_dislikes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare target_listing bigint := coalesce(new.listing_id, old.listing_id);
begin
  update public.listings
  set dislikes = (select count(*)::integer from public.listing_dislikes where listing_id = target_listing)
  where id = target_listing;
  return null;
end
$$;

drop trigger if exists listing_dislikes_sync on public.listing_dislikes;
create trigger listing_dislikes_sync
  after insert or delete on public.listing_dislikes
  for each row execute function public.sync_listing_dislikes();
revoke all on function public.sync_listing_dislikes() from public, anon, authenticated;

create or replace view public.provider_dislike_counts as
  select provider_id, count(*)::integer as n
  from public.provider_dislikes
  group by provider_id;
grant select on public.provider_dislike_counts to anon, authenticated;

create or replace function public.set_listing_reaction(p_listing_id bigint, p_reaction text)
returns table(likes integer, dislikes integer, reaction text)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  next_reaction text := lower(trim(p_reaction));
  target_listing bigint;
  likes_total integer;
  dislikes_total integer;
begin
  if actor_id is null then raise exception 'Sign in to react to a property'; end if;
  if next_reaction is null or next_reaction not in ('like', 'dislike', 'none') then raise exception 'Invalid reaction'; end if;
  if not exists (select 1 from public.profiles where id = actor_id and status = 'active') then
    raise exception 'Your account cannot react to listings';
  end if;

  select id into target_listing
  from public.listings
  where id = p_listing_id and status = 'approved'
  for update;
  if not found then raise exception 'This property is not available'; end if;

  if next_reaction = 'like' and exists (
    select 1 from public.listing_likes where user_id = actor_id and listing_id = target_listing
  ) then next_reaction := 'none';
  elsif next_reaction = 'dislike' and exists (
    select 1 from public.listing_dislikes where user_id = actor_id and listing_id = target_listing
  ) then next_reaction := 'none';
  end if;

  delete from public.listing_likes where user_id = actor_id and listing_id = target_listing;
  delete from public.listing_dislikes where user_id = actor_id and listing_id = target_listing;

  if next_reaction = 'like' then
    insert into public.listing_likes (user_id, listing_id) values (actor_id, target_listing);
  elsif next_reaction = 'dislike' then
    insert into public.listing_dislikes (user_id, listing_id) values (actor_id, target_listing);
  end if;

  select count(*)::integer into likes_total from public.listing_likes where listing_id = target_listing;
  select count(*)::integer into dislikes_total from public.listing_dislikes where listing_id = target_listing;
  return query select likes_total, dislikes_total, nullif(next_reaction, 'none');
end
$$;

create or replace function public.set_provider_reaction(p_provider_id bigint, p_reaction text)
returns table(likes integer, dislikes integer, reaction text)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  next_reaction text := lower(trim(p_reaction));
  target_provider bigint;
  likes_total integer;
  dislikes_total integer;
begin
  if actor_id is null then raise exception 'Sign in to react to a service'; end if;
  if next_reaction is null or next_reaction not in ('like', 'dislike', 'none') then raise exception 'Invalid reaction'; end if;
  if not exists (select 1 from public.profiles where id = actor_id and status = 'active') then
    raise exception 'Your account cannot react to services';
  end if;

  select id into target_provider
  from public.providers
  where id = p_provider_id and status = 'approved'
  for update;
  if not found then raise exception 'This service is not available'; end if;

  if next_reaction = 'like' and exists (
    select 1 from public.provider_likes where user_id = actor_id and provider_id = target_provider
  ) then next_reaction := 'none';
  elsif next_reaction = 'dislike' and exists (
    select 1 from public.provider_dislikes where user_id = actor_id and provider_id = target_provider
  ) then next_reaction := 'none';
  end if;

  delete from public.provider_likes where user_id = actor_id and provider_id = target_provider;
  delete from public.provider_dislikes where user_id = actor_id and provider_id = target_provider;

  if next_reaction = 'like' then
    insert into public.provider_likes (user_id, provider_id) values (actor_id, target_provider);
  elsif next_reaction = 'dislike' then
    insert into public.provider_dislikes (user_id, provider_id) values (actor_id, target_provider);
  end if;

  select count(*)::integer into likes_total from public.provider_likes where provider_id = target_provider;
  select count(*)::integer into dislikes_total from public.provider_dislikes where provider_id = target_provider;
  return query select likes_total, dislikes_total, nullif(next_reaction, 'none');
end
$$;

revoke all on function public.set_listing_reaction(bigint, text) from public, anon;
revoke all on function public.set_provider_reaction(bigint, text) from public, anon;
grant execute on function public.set_listing_reaction(bigint, text) to authenticated;
grant execute on function public.set_provider_reaction(bigint, text) to authenticated;

notify pgrst, 'reload schema';

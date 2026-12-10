-- Run after 022_listing_service_reactions.sql. Adds district-aware service
-- ratings and provider reels for the Services showroom.

alter table public.profiles
  add column if not exists district text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired_role text := coalesce(new.raw_user_meta_data->>'role', 'tenant');
  broker_mode text;
begin
  if desired_role not in ('tenant', 'owner', 'agent', 'broker', 'caretaker', 'provider', 'truck_owner', 'event_host') then
    desired_role := 'tenant';
  end if;
  select value#>>'{}' into broker_mode from public.app_settings where key = 'broker_approval';
  insert into public.profiles (id, full_name, phone, district, role, status)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'phone',
    nullif(trim(new.raw_user_meta_data->>'district'), ''),
    desired_role::public.user_role,
    case when desired_role = 'broker' and broker_mode = 'manual'
      then 'pending'::public.acct_status else 'active'::public.acct_status end
  );
  return new;
end
$$;

alter table public.short_videos
  add column if not exists provider_id bigint references public.providers(id) on delete cascade,
  add column if not exists created_at timestamptz not null default now();

alter table public.short_videos
  drop constraint if exists short_videos_seconds_check;

create index if not exists short_videos_provider_created_idx
  on public.short_videos (provider_id, created_at desc)
  where provider_id is not null;

create table if not exists public.provider_ratings (
  provider_id bigint not null references public.providers(id) on delete cascade,
  rater uuid not null references public.profiles(id) on delete cascade,
  score integer not null check (score between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider_id, rater)
);

create index if not exists provider_ratings_provider_idx
  on public.provider_ratings (provider_id);

alter table public.provider_ratings enable row level security;
revoke all on public.provider_ratings from anon, authenticated;
grant select on public.provider_ratings to authenticated;

drop policy if exists "read own provider rating" on public.provider_ratings;
create policy "read own provider rating" on public.provider_ratings
  for select to authenticated using (rater = auth.uid());

create or replace view public.provider_rating_summary as
  select provider_id, round(avg(score)::numeric, 1) as avg_score,
         count(*)::integer as rating_count
  from public.provider_ratings
  group by provider_id;
grant select on public.provider_rating_summary to anon, authenticated;

insert into public.app_settings (key, value)
values ('service_video_max_seconds', '5'::jsonb)
on conflict (key) do nothing;

create or replace function public.provider_video_duration_limit()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (value#>>'{}')::integer from public.app_settings
                   where key = 'service_video_max_seconds'), 5)
$$;
revoke all on function public.provider_video_duration_limit() from public;
grant execute on function public.provider_video_duration_limit() to anon, authenticated;

create or replace function public.validate_provider_short_video()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  provider_owner uuid;
  max_seconds integer;
begin
  if new.provider_id is null then return new; end if;

  select owner into provider_owner
  from public.providers
  where id = new.provider_id;
  if not found then raise exception 'Service provider not found'; end if;
  if not public.is_admin() and (auth.uid() is null or new.owner <> auth.uid() or provider_owner <> auth.uid()) then
    raise exception 'You can only add reels to your own service';
  end if;

  max_seconds := public.provider_video_duration_limit();
  if max_seconds < 5 or max_seconds > 60 then
    raise exception 'The configured service video limit must be between 5 and 60 seconds';
  end if;
  if new.seconds is null or new.seconds <= 0 or new.seconds > max_seconds then
    raise exception 'Service reels must be between 0 and % seconds', max_seconds;
  end if;
  return new;
end
$$;

drop trigger if exists validate_provider_short_video on public.short_videos;
create trigger validate_provider_short_video
  before insert or update on public.short_videos
  for each row execute function public.validate_provider_short_video();
revoke all on function public.validate_provider_short_video() from public, anon, authenticated;

drop policy if exists "public videos" on public.short_videos;
create policy "public approved service reels" on public.short_videos
  for select to anon, authenticated
  using (
    provider_id is null
    or exists (
      select 1 from public.providers p
      where p.id = provider_id and p.status = 'approved'
    )
    or owner = auth.uid()
    or public.is_admin()
  );

drop policy if exists "owners manage videos" on public.short_videos;
create policy "owners manage videos" on public.short_videos
  for all to authenticated
  using (owner = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      owner = auth.uid()
      and (
        provider_id is null
        or exists (
          select 1 from public.providers p
          where p.id = provider_id and p.owner = auth.uid()
        )
      )
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('provider-videos', 'provider-videos', true, 26214400,
        array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public provider videos" on storage.objects;
create policy "public provider videos" on storage.objects
  for select using (bucket_id = 'provider-videos');

drop policy if exists "upload own provider videos" on storage.objects;
create policy "upload own provider videos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'provider-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "delete own provider videos" on storage.objects;
create policy "delete own provider videos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'provider-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create or replace function public.set_provider_rating(p_provider_id bigint, p_score integer)
returns table(my_score integer, avg_score numeric, rating_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  actor_status text;
  actor_district text;
  provider_owner uuid;
  provider_district text;
begin
  if actor_id is null then raise exception 'Sign in to rate a service'; end if;
  if p_score is null or p_score < 1 or p_score > 5 then raise exception 'Choose a rating from 1 to 5'; end if;

  select status::text, district into actor_status, actor_district
  from public.profiles where id = actor_id;
  if actor_status is distinct from 'active' then raise exception 'Your account cannot rate services'; end if;
  if coalesce(trim(actor_district), '') = '' then raise exception 'Set your district in Account settings before rating a service'; end if;

  select owner, district into provider_owner, provider_district
  from public.providers
  where id = p_provider_id and status = 'approved';
  if not found then raise exception 'This service is not available'; end if;
  if provider_owner = actor_id then raise exception 'You cannot rate your own service'; end if;
  if lower(trim(coalesce(provider_district, ''))) <> lower(trim(actor_district)) then
    raise exception 'You can only rate services in your district';
  end if;

  insert into public.provider_ratings (provider_id, rater, score)
  values (p_provider_id, actor_id, p_score)
  on conflict (provider_id, rater)
  do update set score = excluded.score, updated_at = now();

  return query
    select p_score, round(avg(r.score)::numeric, 1), count(*)::integer
    from public.provider_ratings r
    where r.provider_id = p_provider_id;
end
$$;
revoke all on function public.set_provider_rating(bigint, integer) from public, anon;
grant execute on function public.set_provider_rating(bigint, integer) to authenticated;

notify pgrst, 'reload schema';

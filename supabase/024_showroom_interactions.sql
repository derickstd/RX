-- Run after 023_service_showroom.sql. Enables community reels, reactions,
-- comments, and conversations with a reel's creator.

alter table public.short_videos
  add column if not exists caption text not null default '',
  add column if not exists creator_name text,
  add column if not exists creator_district text;

update public.short_videos video
set creator_name = coalesce(nullif(trim(profile.full_name), ''), 'Rx member'),
    creator_district = profile.district
from public.profiles profile
where profile.id = video.owner
  and (video.creator_name is null or video.creator_district is null);

alter table public.short_videos
  drop constraint if exists short_videos_caption_length_check;
alter table public.short_videos
  add constraint short_videos_caption_length_check
  check (char_length(trim(caption)) <= 500);

create or replace function public.validate_short_video_content()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  account_status text;
  account_name text;
  account_district text;
  provider_owner uuid;
  max_seconds integer;
begin
  if actor_id is null or (new.owner <> actor_id and not public.is_admin()) then
    raise exception 'You can only upload reels for your own account';
  end if;

  select status::text, full_name, district
  into account_status, account_name, account_district
  from public.profiles
  where id = new.owner;
  if account_status is distinct from 'active' then
    raise exception 'An active Rx account is required to upload a reel';
  end if;
  if coalesce(trim(account_district), '') = '' then
    raise exception 'Set your district in Account settings before uploading a reel';
  end if;

  if new.provider_id is not null then
    select owner into provider_owner
    from public.providers
    where id = new.provider_id and status = 'approved';
    if not found then raise exception 'Choose an approved service'; end if;
    if provider_owner <> new.owner and not public.is_admin() then
      raise exception 'You can only attach a reel to your own service';
    end if;
  end if;

  max_seconds := public.provider_video_duration_limit();
  if max_seconds < 5 or max_seconds > 60 then
    raise exception 'The configured service video limit must be between 5 and 60 seconds';
  end if;
  if new.seconds is null or new.seconds <= 0 or new.seconds > max_seconds then
    raise exception 'Reels must be between 0 and % seconds', max_seconds;
  end if;
  if char_length(trim(coalesce(new.caption, ''))) > 500 then
    raise exception 'Reel captions must be 500 characters or fewer';
  end if;

  new.caption := trim(coalesce(new.caption, ''));
  new.creator_name := coalesce(nullif(trim(account_name), ''), 'Rx member');
  new.creator_district := trim(account_district);
  return new;
end
$$;

drop trigger if exists validate_provider_short_video on public.short_videos;
drop trigger if exists validate_short_video_content on public.short_videos;
create trigger validate_short_video_content
  before insert or update on public.short_videos
  for each row execute function public.validate_short_video_content();
revoke all on function public.validate_short_video_content() from public, anon, authenticated;

create or replace function public.can_view_short_video(p_video_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.short_videos video
    join public.profiles creator on creator.id = video.owner
    left join public.providers provider on provider.id = video.provider_id
    where video.id = p_video_id
      and (
        (creator.status = 'active' and (video.provider_id is null or provider.status = 'approved'))
        or video.owner = auth.uid()
        or public.is_admin()
      )
  )
$$;
revoke all on function public.can_view_short_video(bigint) from public;
grant execute on function public.can_view_short_video(bigint) to anon, authenticated;

drop policy if exists "public approved service reels" on public.short_videos;
drop policy if exists "showroom reel visibility" on public.short_videos;
create policy "showroom reel visibility" on public.short_videos
  for select to anon, authenticated
  using (public.can_view_short_video(id));

create or replace function public.can_engage_short_video(p_video_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles viewer
    join public.short_videos video on video.id = p_video_id
    left join public.providers provider on provider.id = video.provider_id
    where viewer.id = auth.uid()
      and viewer.status = 'active'
      and coalesce(trim(viewer.district), '') <> ''
      and public.can_view_short_video(video.id)
      and lower(trim(viewer.district)) = lower(trim(coalesce(provider.district, video.creator_district, '')))
      and (video.provider_id is null or provider.status = 'approved')
  )
$$;
revoke all on function public.can_engage_short_video(bigint) from public;
grant execute on function public.can_engage_short_video(bigint) to anon, authenticated;

create table if not exists public.short_video_reactions (
  video_id bigint not null references public.short_videos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction text not null check (reaction in ('like', 'dislike')),
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);

alter table public.short_video_reactions enable row level security;
revoke all on public.short_video_reactions from anon, authenticated;
grant select on public.short_video_reactions to authenticated;

drop policy if exists "read own short video reactions" on public.short_video_reactions;
create policy "read own short video reactions" on public.short_video_reactions
  for select to authenticated using (user_id = auth.uid());

create or replace view public.short_video_reaction_counts as
  select video_id,
    count(*) filter (where reaction = 'like')::integer as likes,
    count(*) filter (where reaction = 'dislike')::integer as dislikes
  from public.short_video_reactions
  where public.can_view_short_video(video_id)
  group by video_id;
grant select on public.short_video_reaction_counts to anon, authenticated;

create or replace function public.set_short_video_reaction(p_video_id bigint, p_reaction text)
returns table(likes integer, dislikes integer, reaction text)
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception 'Sign in to react to a reel'; end if;
  if p_reaction is null or p_reaction not in ('like', 'dislike', 'none') then
    raise exception 'Choose like or dislike';
  end if;
  if not public.can_engage_short_video(p_video_id) then
    raise exception 'Reels can only be engaged with by active accounts in the same district';
  end if;

  if p_reaction = 'none' then
    delete from public.short_video_reactions
    where video_id = p_video_id and user_id = actor_id;
  else
    insert into public.short_video_reactions (video_id, user_id, reaction)
    values (p_video_id, actor_id, p_reaction)
    on conflict (video_id, user_id)
    do update set reaction = excluded.reaction, created_at = now();
  end if;

  return query
    select
      count(*) filter (where item.reaction = 'like')::integer,
      count(*) filter (where item.reaction = 'dislike')::integer,
      (select own.reaction from public.short_video_reactions own
       where own.video_id = p_video_id and own.user_id = actor_id)
    from public.short_video_reactions item
    where item.video_id = p_video_id;
end
$$;
revoke all on function public.set_short_video_reaction(bigint, text) from public, anon;
grant execute on function public.set_short_video_reaction(bigint, text) to authenticated;

create table if not exists public.short_video_comments (
  id bigint generated by default as identity primary key,
  video_id bigint not null references public.short_videos(id) on delete cascade,
  author uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default 'Rx member',
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists short_video_comments_video_created_idx
  on public.short_video_comments (video_id, created_at desc, id desc);

alter table public.short_video_comments enable row level security;
revoke all on public.short_video_comments from anon, authenticated;
grant select on public.short_video_comments to anon, authenticated;
grant insert on public.short_video_comments to authenticated;

drop policy if exists "read public short video comments" on public.short_video_comments;
create policy "read public short video comments" on public.short_video_comments
  for select to anon, authenticated
  using (exists (
    select 1 from public.short_videos video where video.id = video_id
  ));

drop policy if exists "active users comment on local reels" on public.short_video_comments;
create policy "active users comment on local reels" on public.short_video_comments
  for insert to authenticated
  with check (
    author = auth.uid()
    and char_length(trim(body)) between 1 and 500
    and public.can_engage_short_video(video_id)
  );

create or replace function public.set_short_video_comment_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.author <> auth.uid() then raise exception 'You can only comment as your own account'; end if;
  if not public.can_engage_short_video(new.video_id) then
    raise exception 'Comments are limited to active accounts in the same district';
  end if;
  select coalesce(nullif(trim(full_name), ''), 'Rx member')
  into new.author_name
  from public.profiles
  where id = new.author and status = 'active';
  if new.author_name is null then raise exception 'An active Rx account is required to comment'; end if;
  new.body := trim(new.body);
  new.created_at := now();
  return new;
end
$$;

drop trigger if exists set_short_video_comment_author on public.short_video_comments;
create trigger set_short_video_comment_author
  before insert on public.short_video_comments
  for each row execute function public.set_short_video_comment_author();
revoke all on function public.set_short_video_comment_author() from public, anon, authenticated;

create or replace view public.short_video_comment_counts as
  select video_id, count(*)::integer as comments
  from public.short_video_comments
  where public.can_view_short_video(video_id)
  group by video_id;
grant select on public.short_video_comment_counts to anon, authenticated;

alter table public.conversations
  drop constraint if exists conversations_context_type_check;
alter table public.conversations
  add constraint conversations_context_type_check
  check (context_type in ('listing', 'provider', 'tenancy', 'workspace', 'video'));

create or replace function public.start_short_video_conversation(p_video_id bigint)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_id uuid := auth.uid();
  creator_id uuid;
  creator_name text;
  first_participant uuid;
  second_participant uuid;
  conversation_id uuid;
begin
  if actor_id is null then raise exception 'Sign in to start a conversation'; end if;
  if not public.can_engage_short_video(p_video_id) then
    raise exception 'This reel is not available in your district';
  end if;

  select owner, coalesce(nullif(trim(short_videos.creator_name), ''), 'Rx member')
  into creator_id, creator_name
  from public.short_videos
  where id = p_video_id;
  if not found then raise exception 'This reel is no longer available'; end if;
  if creator_id = actor_id then raise exception 'You cannot message your own account'; end if;
  if not exists (select 1 from public.profiles where id = creator_id and status = 'active') then
    raise exception 'This creator is not available for messaging';
  end if;

  if actor_id < creator_id then
    first_participant := actor_id;
    second_participant := creator_id;
  else
    first_participant := creator_id;
    second_participant := actor_id;
  end if;

  insert into public.conversations (
    participant_one, participant_two, context_type, context_id, context_title, created_by
  ) values (
    first_participant, second_participant, 'video', p_video_id::text,
    'Showroom · ' || creator_name, actor_id
  )
  on conflict (participant_one, participant_two, context_type, context_id) do nothing
  returning id into conversation_id;

  if conversation_id is null then
    select id into conversation_id
    from public.conversations
    where participant_one = first_participant
      and participant_two = second_participant
      and context_type = 'video'
      and context_id = p_video_id::text;
  end if;
  return conversation_id;
end
$$;
revoke all on function public.start_short_video_conversation(bigint) from public, anon;
grant execute on function public.start_short_video_conversation(bigint) to authenticated;

notify pgrst, 'reload schema';

-- Run after 015_engagement_autopay_safety.sql to enable photo galleries.
alter table public.listings
  add column if not exists photo_urls text[] not null default '{}'::text[];

update public.listings
set photo_urls = array[photo_url]::text[]
where photo_url is not null and cardinality(photo_urls) = 0;

alter table public.providers
  add column if not exists photo_urls text[] not null default '{}'::text[];

update public.providers
set photo_urls = array[photo_url]::text[]
where photo_url is not null and cardinality(photo_urls) = 0;

notify pgrst, 'reload schema';

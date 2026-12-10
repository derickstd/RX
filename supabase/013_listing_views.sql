-- Run after 012_wallet_profile_guard. Count public property detail views.
alter table public.listings
  add column if not exists views integer not null default 0;

create or replace function public.record_listing_view(p_listing_id bigint)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare updated_views integer;
begin
  update public.listings
  set views = coalesce(views, 0) + 1
  where id = p_listing_id and status = 'approved'
  returning views into updated_views;

  return updated_views;
end $$;

revoke all on function public.record_listing_view(bigint) from public;
grant execute on function public.record_listing_view(bigint) to anon, authenticated;

notify pgrst, 'reload schema';

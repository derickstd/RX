-- Run AFTER 004. Owner listing posting, photo storage, and approval protection.
alter table listings add column if not exists photo_url text;
alter table listings alter column owner set default auth.uid();

-- Non-admins can never publish or verify their own listings.
create or replace function protect_listing() returns trigger language plpgsql as $$
begin
  if not is_admin() then
    if tg_op = 'INSERT' then new.status := 'pending'; new.verified := false;
    else new.status := old.status; new.verified := old.verified; end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_listing_trg on listings;
create trigger protect_listing_trg before insert or update on listings for each row execute function protect_listing();

-- Photo bucket: anyone can view, signed-in users can upload only into their own folder.
insert into storage.buckets (id, name, public) values ('listing-photos','listing-photos', true) on conflict do nothing;
drop policy if exists "photos are public" on storage.objects;
create policy "photos are public" on storage.objects for select using (bucket_id = 'listing-photos');
drop policy if exists "upload own photos" on storage.objects;
create policy "upload own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own photos" on storage.objects;
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Run after 008_providers. Adds public listing photos with owner-only uploads.
alter table public.providers add column if not exists photo_url text;

insert into storage.buckets (id, name, public)
values ('provider-photos', 'provider-photos', true)
on conflict (id) do nothing;

drop policy if exists "public provider photos" on storage.objects;
create policy "public provider photos" on storage.objects
  for select using (bucket_id = 'provider-photos');

drop policy if exists "upload own provider photos" on storage.objects;
create policy "upload own provider photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'provider-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "delete own provider photos" on storage.objects;
create policy "delete own provider photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'provider-photos' and (storage.foldername(name))[1] = auth.uid()::text);

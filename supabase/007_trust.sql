-- Run AFTER 006. Ratings, auto-flagging, appeals, broker documents, AND a security fix:
-- schema.sql left several tables without row security. This file locks them.
alter table ratings enable row level security; alter table broker_applications enable row level security;
alter table vehicles enable row level security; alter table events enable row level security;
alter table standing_orders enable row level security; alter table short_videos enable row level security;

drop policy if exists "see my ratings" on ratings;
create policy "see my ratings" on ratings for select using (rater = auth.uid() or ratee = auth.uid() or is_admin());
drop policy if exists "public approved vehicles" on vehicles;
create policy "public approved vehicles" on vehicles for select using (status = 'approved' or owner = auth.uid() or is_admin());
drop policy if exists "owners manage vehicles" on vehicles;
create policy "owners manage vehicles" on vehicles for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());
drop policy if exists "public approved events" on events;
create policy "public approved events" on events for select using (status = 'approved' or host = auth.uid() or is_admin());
drop policy if exists "hosts manage events" on events;
create policy "hosts manage events" on events for all using (host = auth.uid() or is_admin()) with check (host = auth.uid() or is_admin());
drop policy if exists "my standing orders" on standing_orders;
create policy "my standing orders" on standing_orders for all using (tenant = auth.uid() or landlord = auth.uid() or is_admin()) with check (tenant = auth.uid() or landlord = auth.uid() or is_admin());
drop policy if exists "public videos" on short_videos;
create policy "public videos" on short_videos for select using (true);
drop policy if exists "owners manage videos" on short_videos;
create policy "owners manage videos" on short_videos for all using (owner = auth.uid() or is_admin()) with check (owner = auth.uid() or is_admin());

-- Tighter flags and appeals: users only read their own; admins manage; users appeal through submit_appeal().
drop policy if exists "own appeals" on appeals;
drop policy if exists "read own appeals" on appeals;
create policy "read own appeals" on appeals for select using (user_id = auth.uid() or is_admin());
drop policy if exists "admin handles appeals" on appeals;
create policy "admin handles appeals" on appeals for update using (is_admin());
drop policy if exists "admin manages flags" on flags;
create policy "admin manages flags" on flags for all using (is_admin());

-- Let trusted database functions (not users) change status.
create or replace function protect_profile() returns trigger language plpgsql as $$
begin
  if not is_admin() and current_setting('rx.system', true) is distinct from '1'
     and (new.role <> old.role or new.status <> old.status or new.credits <> old.credits) then
    raise exception 'Not allowed'; end if;
  return new;
end $$;

create or replace view rating_summary as
  select ratee as user_id, round(avg(score)::numeric, 1) as avg_score, count(*) as n from ratings group by ratee;
grant select on rating_summary to authenticated;

-- Only people with a real tenancy together can rate each other. One rating per pair; 3+ ratings averaging under 2 flags the account.
create or replace function rate_user(p_ratee uuid, p_score int, p_comment text) returns void language plpgsql security definer as $$
declare avg_s numeric; cnt int; st acct_status;
begin
  if p_score < 1 or p_score > 5 then raise exception 'Score must be 1 to 5'; end if;
  if p_ratee = auth.uid() then raise exception 'You cannot rate yourself'; end if;
  if not exists (select 1 from tenants t where (t.owner = auth.uid() and t.user_id = p_ratee) or (t.user_id = auth.uid() and t.owner = p_ratee)) then
    raise exception 'You can only rate people you have a tenancy with'; end if;
  delete from ratings where rater = auth.uid() and ratee = p_ratee;
  insert into ratings(rater, ratee, score, comment) values (auth.uid(), p_ratee, p_score, left(p_comment, 500));
  select avg(score), count(*) into avg_s, cnt from ratings where ratee = p_ratee;
  if cnt >= 3 and avg_s < 2 then
    select status into st from profiles where id = p_ratee;
    if st = 'active' then
      perform set_config('rx.system', '1', true);
      update profiles set status = 'flagged' where id = p_ratee;
      insert into flags(user_id, reason) values (p_ratee, 'Automatic: low ratings from '||cnt||' people');
    end if;
  end if;
end $$;

create or replace function submit_appeal(p_message text) returns void language plpgsql security definer as $$
declare st acct_status; fid bigint;
begin
  select status into st from profiles where id = auth.uid();
  if st not in ('flagged','suspended') then raise exception 'Your account is not flagged'; end if;
  if exists (select 1 from appeals where user_id = auth.uid() and status = 'open') then raise exception 'You already have an open appeal'; end if;
  select id into fid from flags where user_id = auth.uid() order by id desc limit 1;
  insert into appeals(flag_id, user_id, message) values (fid, auth.uid(), left(p_message, 1000));
end $$;

-- Broker documents: private bucket, each broker uploads only into their own folder; admins can view.
alter table broker_applications alter column user_id set default auth.uid();
drop policy if exists "own applications" on broker_applications;
create policy "own applications" on broker_applications for select using (user_id = auth.uid() or is_admin());
drop policy if exists "apply as broker" on broker_applications;
create policy "apply as broker" on broker_applications for insert with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "admin reviews applications" on broker_applications;
create policy "admin reviews applications" on broker_applications for update using (is_admin());
insert into storage.buckets (id, name, public) values ('broker-docs','broker-docs', false) on conflict do nothing;
drop policy if exists "upload own broker docs" on storage.objects;
create policy "upload own broker docs" on storage.objects for insert to authenticated
  with check (bucket_id = 'broker-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "view broker docs" on storage.objects;
create policy "view broker docs" on storage.objects for select to authenticated
  using (bucket_id = 'broker-docs' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));

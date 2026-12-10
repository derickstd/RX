-- Run AFTER schema.sql. Adds listing columns, auto-profile on signup, and sample listings.
alter table listings add column if not exists area text, add column if not exists landmark text, add column if not exists phone text,
  add column if not exists amenities text[] default '{}', add column if not exists blurb text, add column if not exists period text,
  add column if not exists beds int, add column if not exists baths int, add column if not exists verified boolean default false;

-- New signups become a profile. Only safe roles can be self-chosen: admin can NEVER come from the sign-up form.
create or replace function handle_new_user() returns trigger language plpgsql security definer as $$
declare want text := coalesce(new.raw_user_meta_data->>'role','tenant'); mode text;
begin
  if want not in ('tenant','owner','agent','broker','caretaker','provider','truck_owner','event_host') then want := 'tenant'; end if;
  select value#>>'{}' into mode from app_settings where key = 'broker_approval';
  insert into profiles(id, full_name, phone, district, role, status)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone',
          nullif(trim(new.raw_user_meta_data->>'district'), ''), want::user_role,
          case when want = 'broker' and mode = 'manual' then 'pending'::acct_status else 'active'::acct_status end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Block users from promoting themselves or editing their own credits/status.
create or replace function protect_profile() returns trigger language plpgsql as $$
begin
  if not is_admin() and current_setting('rx.system', true) is distinct from '1'
     and (new.role <> old.role or new.status <> old.status or new.credits <> old.credits) then
    raise exception 'Not allowed'; end if;
  return new;
end $$;
drop trigger if exists protect_profile_trg on profiles;
create trigger protect_profile_trg before update on profiles for each row execute function protect_profile();
drop policy if exists "edit own profile" on profiles;
create policy "edit own profile" on profiles for update using (id = auth.uid());

do $$ begin if not exists (select 1 from listings) then
insert into listings(title,category,mode,price,period,beds,baths,district,area,landmark,lat,lng,verified,phone,amenities,blurb,status) values
('2-bedroom flat with water tank','Apartment','Rent',900000,'month',2,1,'Kampala','Ntinda','Near Ntinda Shopping Complex',0.3536,32.6122,true,'256700000001','{Water,Power,Security,Parking}','Quiet gated compound with tiled floors.','approved'),
('Plot of land, ready title','Land','Sale',85000000,null,null,null,'Mbarara','Kakoba','Near Kakoba Division offices',-0.6072,30.6545,false,'256700000003','{Power,Water}','50 by 100 ft, freehold title.','approved'),
('Lake-view apartment','Apartment','Rent',1800000,'month',3,2,'Entebbe','Kitoro','Near Botanical Gardens',0.0512,32.4637,true,'256700000005','{Water,Power,Security,Parking}','Balcony with lake view.','approved');
end if; end $$;

-- FIRST ADMIN: create your account in the app, then run this in the Supabase SQL Editor,
-- replacing the email. Do not expose this database-side promotion through the app.
-- do $$
-- declare target_id uuid;
-- begin
--   select id into target_id from auth.users where lower(email) = lower('YOU@example.com') limit 1;
--   if target_id is null then raise exception 'Create an account with this email first'; end if;
--   perform set_config('rx.system', '1', true);
--   update public.profiles set role = 'admin', status = 'active' where id = target_id;
-- end $$;

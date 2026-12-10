-- Fixes "Database error saving new user". Run any time after 002. Safe to run twice.
-- Cause: the signup trigger ran without a fixed search_path, so it could not find the "profiles" table.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare want text := coalesce(new.raw_user_meta_data->>'role','tenant'); approval text;
begin
  if want not in ('tenant','owner','agent','broker','caretaker','provider','truck_owner','event_host') then want := 'tenant'; end if;
  select value#>>'{}' into approval from public.app_settings where key = 'broker_approval';
  insert into public.profiles(id, full_name, phone, role, status)
  values (new.id, new.raw_user_meta_data->>'full_name', nullif(new.raw_user_meta_data->>'phone',''), want::public.user_role,
          case when want = 'broker' and approval = 'manual' then 'pending'::public.acct_status else 'active'::public.acct_status end);
  return new;
end $$;

-- Same hardening for every other trusted function (skips any you have not created yet).
do $$ declare f text; begin
  foreach f in array array['public.is_admin()','public.transfer_credits(text,bigint)','public.buy_credits_demo(bigint)',
    'public.request_cashout(bigint,text)','public.rate_user(uuid,int,text)','public.submit_appeal(text)','public.claim_tenancy(text)'] loop
    begin execute 'alter function ' || f || ' set search_path = public'; exception when undefined_function then null; end;
  end loop;
end $$;

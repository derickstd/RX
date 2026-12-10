-- Run after 011_provider_photos. Allows wallet RPCs to update credits through profile protection.
create or replace function public.protect_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.is_admin() and current_setting('rx.system', true) is distinct from '1'
     and (new.role <> old.role or new.status <> old.status or new.credits <> old.credits) then
    raise exception 'Not allowed'; end if;
  return new;
end $$;

create or replace function public.buy_credits_demo(amount bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select (value#>>'{}')::boolean from public.app_settings where key='demo_payments'), false) is not true then
    raise exception 'Buying credits needs a real payment'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if (select status from public.profiles where id = auth.uid()) = 'suspended' then raise exception 'Account suspended'; end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits + amount where id = auth.uid();
  insert into public.credit_ledger(user_id,kind,credits,note) values (auth.uid(),'buy',amount,'Test purchase');
end $$;

create or replace function public.request_cashout(amount bigint, cur text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.profiles; price numeric; pct numeric; rate numeric; payout numeric;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if cur not in ('UGX','USD','KES','RWF') then raise exception 'Unsupported currency'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  if me.status = 'suspended' then raise exception 'Account suspended'; end if;
  if me.credits < amount then raise exception 'Not enough credits'; end if;
  select (value#>>'{}')::numeric into price from public.app_settings where key='credit_price_ugx';
  select (value#>>'{}')::numeric into pct from public.app_settings where key='cashout_fee_pct';
  select (value->>cur)::numeric into rate from public.app_settings where key='rates';
  payout := floor(amount * price * (1 - pct/100) * rate * 100) / 100;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits - amount where id = me.id;
  insert into public.cashouts(user_id,credits,currency,amount) values (me.id,amount,cur,payout);
  insert into public.credit_ledger(user_id,kind,credits,note) values (me.id,'cashout',-amount,'Cash out '||trim_scale(payout)::text||' '||cur||' (pending payout)');
end $$;

create or replace function public.transfer_credits(to_phone text, amount bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me public.profiles; them public.profiles; fee bigint;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  select * into them from public.profiles where phone = to_phone for update;
  if them.id is null then raise exception 'No user with that phone'; end if;
  if me.id = them.id then raise exception 'Cannot send to yourself'; end if;
  if me.status = 'suspended' or them.status = 'suspended' then raise exception 'Account suspended'; end if;
  select (value#>>'{}')::bigint into fee from public.app_settings where key = 'transfer_fee_credits';
  if me.credits < amount + coalesce(fee,0) then raise exception 'Not enough credits'; end if;
  perform set_config('rx.system', '1', true);
  update public.profiles set credits = credits - amount - coalesce(fee,0) where id = me.id;
  update public.profiles set credits = credits + amount where id = them.id;
  insert into public.credit_ledger(user_id,kind,credits,note) values (me.id,'transfer_out',-amount,'To '||coalesce(them.full_name,to_phone)),
    (them.id,'transfer_in',amount,'From '||coalesce(me.full_name,'user'));
end $$;

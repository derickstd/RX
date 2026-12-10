-- Run AFTER 002. Wallet functions, notices, and a TEST-ONLY credit purchase.
create table if not exists notices (id bigserial primary key, text text not null, created_by uuid, created_at timestamptz default now());
alter table notices enable row level security;
drop policy if exists "everyone reads notices" on notices;
create policy "everyone reads notices" on notices for select using (true);
drop policy if exists "admin writes notices" on notices;
create policy "admin writes notices" on notices for insert with check (is_admin());

-- TEST MODE: lets any signed-in user add credits free. Before real launch run:
--   update app_settings set value = 'false' where key = 'demo_payments';
insert into app_settings values ('demo_payments','true') on conflict do nothing;

create or replace function buy_credits_demo(amount bigint) returns void language plpgsql security definer as $$
begin
  if coalesce((select (value#>>'{}')::boolean from app_settings where key='demo_payments'), false) is not true then
    raise exception 'Buying credits needs a real payment'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if (select status from profiles where id = auth.uid()) = 'suspended' then raise exception 'Account suspended'; end if;
  update profiles set credits = credits + amount where id = auth.uid();
  insert into credit_ledger(user_id,kind,credits,note) values (auth.uid(),'buy',amount,'Test purchase');
end $$;

create or replace function request_cashout(amount bigint, cur text) returns void language plpgsql security definer as $$
declare me profiles; price numeric; pct numeric; rate numeric; payout numeric;
begin
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;
  if cur not in ('UGX','USD','KES','RWF') then raise exception 'Unsupported currency'; end if;
  select * into me from profiles where id = auth.uid() for update;
  if me.status = 'suspended' then raise exception 'Account suspended'; end if;
  if me.credits < amount then raise exception 'Not enough credits'; end if;
  select (value#>>'{}')::numeric into price from app_settings where key='credit_price_ugx';
  select (value#>>'{}')::numeric into pct from app_settings where key='cashout_fee_pct';
  select (value->>cur)::numeric into rate from app_settings where key='rates';
  payout := floor(amount * price * (1 - pct/100) * rate * 100) / 100;
  update profiles set credits = credits - amount where id = me.id;
  insert into cashouts(user_id,credits,currency,amount) values (me.id,amount,cur,payout);
  insert into credit_ledger(user_id,kind,credits,note) values (me.id,'cashout',-amount,'Cash out '||payout||' '||cur||' (pending payout)');
end $$;

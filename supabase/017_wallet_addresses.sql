-- Run after 016_multiple_listing_photos.sql to enable wallet-address transfers.
create sequence if not exists public.wallet_address_seq;

alter table public.profiles
  add column if not exists wallet_address text;

update public.profiles
set wallet_address = 'RX-' || lpad(nextval('public.wallet_address_seq')::text, 10, '0')
where wallet_address is null;

alter table public.profiles
  alter column wallet_address set default ('RX-' || lpad(nextval('public.wallet_address_seq')::text, 10, '0')),
  alter column wallet_address set not null;

create unique index if not exists profiles_wallet_address_uidx
  on public.profiles (wallet_address);

drop function if exists public.transfer_credits(text, bigint);
create function public.transfer_credits(to_wallet_address text, amount bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me profiles;
  them profiles;
  recipient_id uuid;
  fee bigint;
begin
  if auth.uid() is null then raise exception 'Sign in to send credits'; end if;
  if amount <= 0 then raise exception 'Amount must be above 0'; end if;

  select id into recipient_id
  from profiles
  where wallet_address = upper(trim(coalesce(to_wallet_address, '')));
  if recipient_id is null then raise exception 'No Rx wallet has that address'; end if;
  if recipient_id = auth.uid() then raise exception 'Cannot send credits to yourself'; end if;

  perform 1 from profiles where id in (auth.uid(), recipient_id) order by id for update;
  select * into me from profiles where id = auth.uid();
  select * into them from profiles where id = recipient_id;
  if me.status = 'suspended' or them.status = 'suspended' then raise exception 'Account suspended'; end if;

  select (value#>>'{}')::bigint into fee from app_settings where key = 'transfer_fee_credits';
  if me.credits < amount + coalesce(fee, 0) then raise exception 'Not enough credits'; end if;

  perform set_config('rx.system', '1', true);
  update profiles set credits = credits - amount - coalesce(fee, 0) where id = me.id;
  update profiles set credits = credits + amount where id = them.id;
  insert into credit_ledger(user_id, kind, credits, note) values
    (me.id, 'transfer_out', -amount, 'To ' || them.wallet_address),
    (them.id, 'transfer_in', amount, 'From ' || me.wallet_address);
end
$$;

revoke all on function public.transfer_credits(text, bigint) from public, anon;
grant execute on function public.transfer_credits(text, bigint) to authenticated;

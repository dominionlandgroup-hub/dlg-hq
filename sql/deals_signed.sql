-- Contracts signed (Dec 18, 2026, Damien): a seller contract counts as signed when the deal moves from Seller Deals
-- to Buyer Deals, so paper contracts count too (RabbitSign ones count through rs_signed_at). Applied in Supabase.
alter table public.deals add column if not exists signed_at timestamptz;
create or replace function public.deals_stamp_signed() returns trigger language plpgsql as $f$
begin
  if new.signed_at is null and new.board = 'buyer' and tg_op = 'UPDATE' and old.board = 'seller' then new.signed_at := now(); end if;
  return new;
end $f$;
drop trigger if exists deals_stamp_signed on public.deals;
create trigger deals_stamp_signed before update of board on public.deals for each row execute function public.deals_stamp_signed();
-- Also applied Dec 18: the 20 agents Mary sent a link to or left a voicemail for before follow-ups existed were added to agent_drip.

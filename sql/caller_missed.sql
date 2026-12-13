-- Caller screen: missed calls to call back (Dec 13, 2026)
-- Adds one read-only function. Nothing existing is changed.
-- Every missed incoming call on the caller's own line in the last 7 days where the caller has NOT called or texted
-- that number back since. Shown as a red "Call back" box at the top of the caller screen until she calls back.
create or replace function public.caller_missed(tok text) returns json
language plpgsql stable security definer set search_path = public as $$
declare cid bigint; line text;
begin
  cid := caller_auth(tok);
  select right(regexp_replace(coalesce(quo_line,'7042755457'),'\D','','g'),10) into line from caller_accounts where id = cid;
  return coalesce((select json_agg(x order by x.missed_at desc) from (
    select right(regexp_replace(m.their_number,'\D','','g'),10) num, max(m.created_at) missed_at, count(*) n
    from messages m
    where m.channel='call' and m.direction='in'
      and right(regexp_replace(coalesce(m.our_number,''),'\D','','g'),10)=line
      and m.created_at > now() - interval '7 days' and m.their_number is not null
      and (m.body ilike 'missed%' or coalesce(m.duration_s,0)=0)
    group by 1) x
    where not exists (select 1 from messages o where o.direction='out' and o.channel in ('call','sms')
      and right(regexp_replace(coalesce(o.our_number,''),'\D','','g'),10)=line
      and right(regexp_replace(coalesce(o.their_number,''),'\D','','g'),10)=x.num
      and o.created_at > x.missed_at)), '[]'::json);
end $$;
revoke all on function public.caller_missed(text) from public;
grant execute on function public.caller_missed(text) to anon, authenticated;

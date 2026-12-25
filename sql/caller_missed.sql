-- Caller screen: missed calls and texts to call back (Dec 13, 2026; Dec 25, 2026 update)
-- Every missed incoming call or unanswered text on the caller's own line in the last 7 days, plus agents she called
-- who called or texted back on Damien's builders line (980) 217-8806 (their follow-up texts used to come from there),
-- where nobody has called or texted that number back since. STOP texts are left out.
-- Dec 25, 2026 (Damien): the caller can't dial her list until these are called back.
create or replace function public.caller_missed(tok text) returns json
language plpgsql stable security definer set search_path = public as $$
declare cid bigint; line text; bline text := '9802178806';
begin
  cid := caller_auth(tok);
  select right(regexp_replace(coalesce(quo_line,'7042755457'),'\D','','g'),10) into line from caller_accounts where id = cid;
  return coalesce((select json_agg(y order by y.missed_at desc) from (
    select x.num, x.missed_at, x.n, x.kind, x.said,
      (select d.name from agent_drip d where right(regexp_replace(coalesce(d.phone,''),'\D','','g'),10)=x.num limit 1) as name,
      (select d.mls_id from agent_drip d where right(regexp_replace(coalesce(d.phone,''),'\D','','g'),10)=x.num limit 1) as ak
    from (
      select right(regexp_replace(m.their_number,'\D','','g'),10) num, max(m.created_at) missed_at, count(*) n,
        case when bool_or(m.channel='sms') then 'text' else 'call' end kind,
        (array_agg(case when m.channel='sms' then left(m.body,120) end order by m.created_at desc))[1] said
      from messages m
      where m.direction='in' and m.created_at > now() - interval '7 days' and m.their_number is not null
        and ( (m.channel='call' and (m.body ilike 'missed%' or coalesce(m.duration_s,0)=0))
           or (m.channel='sms' and m.body !~* '^\s*(stop|unsubscribe|cancel|end|quit|stop all)\s*$') )
        and ( right(regexp_replace(coalesce(m.our_number,''),'\D','','g'),10)=line
           or (right(regexp_replace(coalesce(m.our_number,''),'\D','','g'),10)=bline
               and exists (select 1 from agent_drip d join agent_calls ac on ac.agent_key=d.mls_id
                           where right(regexp_replace(coalesce(d.phone,''),'\D','','g'),10)=right(regexp_replace(m.their_number,'\D','','g'),10))) )
      group by 1) x
    where not exists (select 1 from messages o where o.direction='out' and o.channel in ('call','sms')
        and right(regexp_replace(coalesce(o.our_number,''),'\D','','g'),10) in (line, bline)
        and right(regexp_replace(coalesce(o.their_number,''),'\D','','g'),10)=x.num
        and o.created_at > x.missed_at
        -- the automatic nudge texts don't count as calling them back
        and not (o.channel='sms' and (o.body ilike '%Quick nudge%' or o.body ilike '%off-market lots for builders every week%' or o.body ilike '%Last note from me%')))
      and not exists (select 1 from messages s where s.direction='in' and s.channel='sms'
        and right(regexp_replace(coalesce(s.their_number,''),'\D','','g'),10)=x.num
        and s.body ~* '^\s*(stop|unsubscribe|cancel|end|quit|stop all)\s*$')
  ) y), '[]'::json);
end $$;
revoke all on function public.caller_missed(text) from public;
grant execute on function public.caller_missed(text) to anon, authenticated;

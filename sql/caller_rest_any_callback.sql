-- Caller queue (Dec 4, 2026): a lead rests until EVERY callback date on it has passed, not just the last call's.
-- Before: Olivia left a voicemail (rests 2 days), then marked another number on the same lead as a bad number,
-- and because the LAST call (bad number) had no callback date the lead jumped straight back to the top (Edith F Russell).
-- Only change from the live function: the "(lc.follow_up_at is null or lc.follow_up_at <= now())" line now checks all calls.
CREATE OR REPLACE FUNCTION public.caller_queue_core(p_test boolean DEFAULT false, p_cid bigint DEFAULT NULL::bigint)
 RETURNS json LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  return coalesce((select json_agg(q order by q.skip, q.due desc, q.cscore desc nulls last, q.spos, q.dpos, q.deal_id) from (
    select d.id deal_id, d.property_label label, s.name stage, s.position spos, coalesce(d.position, 0) dpos, d.call_score cscore,
           (s.name = 'Duet - Needs Skip Trace') skip,
           coalesce(nullif(trim(l.full_name),''), nullif(trim(coalesce(l.first_name,'')||' '||coalesce(l.last_name,'')),''), d.as_meta->>'owner') owner,
           lc.outcome last_outcome, lc.created_at last_at, lc.follow_up_at next_at,
           (s.name = 'Duet - Follow Up') due,
           (select count(*) from caller_calls c where c.deal_id = d.id) tries
      from deals d
      join board_stages s on s.id = d.stage_id
      left join leads l on l.id = d.lead_id
      left join lateral (select * from caller_calls c where c.deal_id = d.id order by c.created_at desc limit 1) lc on true
     where s.name like 'Duet - %'
       and s.name not in ('Duet - Appointment Set','Duet - Not Interested','Duet - Needs Skip Trace',
                          'Duet - Dead Lead','Duet - No Motivation','Duet - 🔎 New Leads (Review)','Duet - Damien Deep Dive')
       and case when p_test then d.property_label like '🧪%' else d.property_label like '📞%' end
       and not exists (select 1 from caller_calls c where c.deal_id = d.id and c.follow_up_at > now())
       and not (s.name = 'Duet - Follow Up' and lc.id is null)
       and not exists (select 1 from caller_claims k where k.deal_id = d.id and k.caller_id is distinct from p_cid and k.claimed_at > now() - interval '15 minutes')
       -- keep hammering: after 3 misses in a row the lead rests 7 days, then comes back (next heir / next number);
       -- it leaves the list only after 10 unanswered tries in total
       and not (coalesce((select bool_and(c3.outcome in ('no_answer','voicemail')) and count(*) = 3
                            from (select outcome from caller_calls c where c.deal_id = d.id order by created_at desc limit 3) c3), false)
                and lc.created_at > now() - interval '7 days')
       and (select count(*) from caller_calls c where c.deal_id = d.id and c.outcome in ('no_answer','voicemail')) < 10
  ) q), '[]'::json);
end $function$;

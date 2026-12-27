-- Dec 26, 2026 (Damien): lots he removes from a campaign also leave Mary's seller dialer.
-- Putting a lot back (↩️ Removed > Put back) deletes the removal, so it returns to her queue.
-- Duplicate-owner removals don't count (the owner is still mailed in another week).
-- Applied live as a patch to caller_queue_core (adds one line before the Follow Up check).
do $$ declare d text; a text := 'and not (s.name = ''Duet - Follow Up'' and lc.id is null)'; begin
  d := pg_get_functiondef('caller_queue_core'::regproc);
  if position('campaign_removals' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'anchor not found'; end if;
  d := replace(d, a, 'and not exists (select 1 from campaign_removals cr where cr.property_id = d.property_id and coalesce(cr.reason,'''') not ilike ''Duplicate%'')
       ' || a);
  execute d;
end $$;

-- Dec 29, 2026 (Damien): "There's no search box on Mary's agents. She can't look up anything."
-- Search every agent on her list (not just the top 150 in the queue) by name, office, phone or county.
create or replace function public.caller_agent_search(tok text, q text) returns json language plpgsql security definer set search_path = public as $$
declare d text := regexp_replace(coalesce(q,''), '\D', '', 'g'); t text := lower(btrim(coalesce(q,'')));
begin
  perform caller_auth(tok);
  if length(t) < 3 then return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('k', k, 'name', name, 'office', office, 'county', replace(coalesce(counties,''), ',', ', '), 'deals', deals) order by deals desc, name)
    from (select * from caller_agent_list() a
           where lower(coalesce(a.name,'')) like '%' || t || '%'
              or lower(coalesce(a.office,'')) like '%' || t || '%'
              or lower(coalesce(a.counties,'')) like '%' || t || '%'
              or (length(d) >= 4 and regexp_replace(coalesce(a.phone,''), '\D', '', 'g') like '%' || d || '%')
           limit 40) z), '[]'::json);
end $$;
revoke all on function public.caller_agent_search(text, text) from public;
grant execute on function public.caller_agent_search(text, text) to anon, authenticated;
select proname from pg_proc where proname='caller_agent_search';

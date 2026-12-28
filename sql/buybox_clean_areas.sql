-- Dec 28, 2026 (Damien): agents type whole sentences into the buy box form ("the Loris area only, in Horry County",
-- "Tri County area: Burke, Caldwell and Catawba counties."). Clean the county and town boxes automatically when a
-- buy box comes in, and keep the original words in the buyer's notes.
-- Broad areas with no real place ("within 30 minutes of Charlotte", "Western NC") are left exactly as typed.

create or replace function public.bb_clean_areas(p_counties text[], p_cities text[], p_zips text[])
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  cty text[] := array['Alamance','Alexander','Alleghany','Anson','Ashe','Avery','Beaufort','Bertie','Bladen','Brunswick','Buncombe','Burke',
    'Cabarrus','Caldwell','Camden','Carteret','Caswell','Catawba','Chatham','Cherokee','Chowan','Clay','Cleveland','Columbus','Craven',
    'Cumberland','Currituck','Dare','Davidson','Davie','Duplin','Durham','Edgecombe','Forsyth','Franklin','Gaston','Gates','Graham',
    'Granville','Greene','Guilford','Halifax','Harnett','Haywood','Henderson','Hertford','Hoke','Hyde','Iredell','Jackson','Johnston',
    'Jones','Lee','Lenoir','Lincoln','Macon','Madison','Martin','McDowell','Mecklenburg','Mitchell','Montgomery','Moore','Nash',
    'New Hanover','Northampton','Onslow','Orange','Pamlico','Pasquotank','Pender','Perquimans','Person','Pitt','Polk','Randolph',
    'Richmond','Robeson','Rockingham','Rowan','Rutherford','Sampson','Scotland','Stanly','Stokes','Surry','Swain','Transylvania',
    'Tyrrell','Union','Vance','Wake','Warren','Washington','Watauga','Wayne','Wilkes','Wilson','Yadkin','Yancey',
    'Abbeville','Aiken','Allendale','Anderson','Bamberg','Barnwell','Berkeley','Calhoun','Charleston','Chester','Chesterfield',
    'Clarendon','Colleton','Darlington','Dillon','Dorchester','Edgefield','Fairfield','Florence','Georgetown','Greenville','Greenwood',
    'Hampton','Horry','Jasper','Kershaw','Lancaster','Laurens','Lexington','Marion','Marlboro','McCormick','Newberry','Oconee',
    'Orangeburg','Pickens','Richland','Saluda','Spartanburg','Sumter','York'];
  raw text; t text; c text; outc text[] := '{}'; outt text[] := '{}'; outz text[] := coalesce(p_zips,'{}'); tok text; z text;
begin
  raw := (select string_agg(x, ' / ' order by o) from (select x, min(o) o from unnest(coalesce(p_counties,'{}') || coalesce(p_cities,'{}')) with ordinality u(x,o) group by x) d);
  if coalesce(btrim(raw),'') = '' then return null; end if;
  -- broad areas: leave as typed
  if raw ~* '(within|radius|minute|hour|anywhere|any where|western north carolina|statewide|all of)' then return null; end if;
  -- already clean: every county entry is a plain county name and every town is 1-3 plain words
  if not exists (select 1 from unnest(coalesce(p_counties,'{}')) x where not (initcap(btrim(regexp_replace(x,'\s*county\s*$','','i'))) = any(cty)))
     and not exists (select 1 from unnest(coalesce(p_cities,'{}')) x where x !~ '^[A-Za-z.'' ]{2,30}$' or x ~* '\m(area|county|counties|zip|only|and|or)\M')
  then return null; end if;
  t := ' ' || lower(regexp_replace(raw, '[^A-Za-z0-9'' ]', ' ', 'g')) || ' ';
  t := regexp_replace(t, '\s+', ' ', 'g');
  -- counties: "X County", a list item that is just a county name, or (for names that aren't common words) the name anywhere
  for tok in select btrim(x) from regexp_split_to_table(regexp_replace(raw, '[()]', ' / ', 'g'), '\s*(/|,|;|:|\s-\s|-|\.|\mand\M|\mor\M|\mincluding\M)\s*') x loop
    tok := initcap(btrim(regexp_replace(regexp_replace(tok, '\m(the|area|areas|only|in|of|county|counties|tri|nc|sc|zip|zips|codes?)\M', ' ', 'gi'), '\s+', ' ', 'g')));
    if tok = any(cty) and not (tok = any(outc)) then outc := outc || tok; end if;
  end loop;
  foreach c in array cty loop
    if c = any(outc) then continue; end if;
    if t ~ (' ' || lower(c) || ' count')
       or (position(' ' || lower(c) || ' ' in t) > 0 and not (c = any(array['Person','Gates','Clay','Orange','Union','Martin','Jackson','Lee','Polk','Wayne','Hyde','Jones','Greene','Franklin','Madison','Washington','Hampton','Marion','Florence','Laurens','Lexington','Sumter','Lincoln','Wilson','Warren','Dare','Davie','Ashe','Calhoun','Jasper','Richmond','Berkeley','Chester','Lancaster','Greenville','Anderson','Graham','Macon','Swain','York','Avery','Scotland','Moore','Stokes','Wake','Pitt','Nash','Hoke','Burke','Wilkes','Richland']))) then
      outc := outc || c;
    end if;
  end loop;
  -- 5-digit zip codes
  for z in select (regexp_matches(' ' || raw || ' ', '[^0-9]([0-9]{5})(?=[^0-9])', 'g'))[1] loop
    if not (z = any(outz)) then outz := outz || z; end if;
  end loop;
  -- towns: split on separators, drop filler words, county names and numbers
  for tok in select btrim(x) from regexp_split_to_table(regexp_replace(raw, '[()]', ' / ', 'g'),
                 '\s*(/|,|;|:|\s-\s|-|\.|\mand\M|\mor\M|\mincluding\M)\s*') x loop
    tok := regexp_replace(tok, '\m(the|area|areas|only|in|of|lots|lot|zip|zips|codes?|county|counties|tri|nc|sc|north carolina|south carolina|near|around|city|town|interest|including)\M', ' ', 'gi');
    tok := btrim(regexp_replace(regexp_replace(tok, '[0-9]+', ' ', 'g'), '\s+', ' ', 'g'));
    if tok = '' or length(tok) < 3 or length(tok) > 30 or tok !~ '^[A-Za-z.''’ ]+$' then continue; end if;
    if initcap(tok) = any(outc) or initcap(tok) = any(cty) then continue; end if;
    tok := regexp_replace(regexp_replace(initcap(tok), '([''’])S\M', '\1s', 'g'), '\s+', ' ', 'g');
    -- common misspellings seen on the form
    tok := case lower(tok) when 'pine bluff' then 'Pinebluff' when 'ashborough' then 'Asheboro' when 'ashboro' then 'Asheboro'
             when 'ramsour' then 'Ramseur' when 'galivants ferry' then 'Galivants Ferry' else tok end;
    if not (tok = any(outt)) then outt := outt || tok; end if;
  end loop;
  if cardinality(outc) = 0 and cardinality(outt) = 0 then return null; end if;
  return jsonb_build_object('counties', to_jsonb(outc), 'cities', to_jsonb(outt), 'zips', to_jsonb(outz), 'raw', raw);
end $$;

create or replace function public.bb_clean_areas_trg() returns trigger language plpgsql set search_path = public as $$
declare j jsonb;
begin
  if new.bb_submitted_at is null then return new; end if;
  if tg_op = 'UPDATE' and new.counties is not distinct from old.counties and new.cities is not distinct from old.cities then return new; end if;
  j := bb_clean_areas(new.counties, new.cities, new.zips);
  if j is null then return new; end if;
  new.counties := array(select jsonb_array_elements_text(j->'counties'));
  new.cities := array(select jsonb_array_elements_text(j->'cities'));
  new.zips := array(select jsonb_array_elements_text(j->'zips'));
  new.notes := btrim(coalesce(new.notes,'') || E'\nArea as typed on the buy box form: "' || (j->>'raw') || '" (cleaned automatically).', E' \n');
  return new;
end $$;

drop trigger if exists aa_bb_clean_areas on public.buyers;
create trigger aa_bb_clean_areas before insert or update of counties, cities on public.buyers
  for each row execute function bb_clean_areas_trg();

-- check on examples (no data changed)
select x.a, bb_clean_areas(x.c, x.t, x.z) from (values
  ('Loris', array['the Loris area only','in Horry County'], array['the Loris area only','in Horry County'], '{}'::text[]),
  ('TriCounty', array['Tri County area: Burke / Caldwell / and Catawba counties.'], array['Tri County area: Burke / Caldwell / and Catawba counties.'], '{}'),
  ('Lauren', array['Union or Chesterfield County-(Monroe-Marshville-Wingate)'], array['Union or Chesterfield County-(Monroe-Marshville-Wingate)'], '{}'),
  ('Moore zip', array['Moore County  ZIP 27281'], array['Moore County  ZIP 27281'], '{}'),
  ('Clean', array['Horry'], array['Loris'], '{}'),
  ('Broad', array['within Charlotte or within a thirty minute radius of Charlotte'], '{}', '{}')
) x(a, c, t, z);

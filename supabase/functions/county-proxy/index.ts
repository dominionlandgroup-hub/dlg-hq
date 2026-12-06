// county-proxy (Dec 6, 2026): a few county GIS servers only answer their own websites, so DLG HQ's browser can't ask them
// for deed dates and zoning. This relays one ArcGIS "query" request to an allowed county server and returns its JSON.
// Locked down: signed-in DLG HQ users only (verify JWT on), https only, listed hosts only, ArcGIS layer /query paths only.
const ALLOW = new Set(["arcgisserver.lincolncountync.gov", "gis.burkenc.org", "gis.gastoncountync.gov"]);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { url, params } = await req.json();
    const u = new URL(String(url));
    if (u.protocol !== "https:" || !ALLOW.has(u.hostname) ||
        !/^\/(arcgis|publicgis)\/rest\/services\/[\w\/]+\/(MapServer|FeatureServer)\/\d+\/query$/.test(u.pathname)) {
      return json({ error: { message: "not an allowed county query" } }, 400);
    }
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) body.set(k, typeof v === "string" ? v : JSON.stringify(v));
    body.set("f", "json");
    const r = await fetch(u.toString(), { method: "POST", body, signal: AbortSignal.timeout(20000) });
    return new Response(await r.text(), { status: r.status, headers: { ...CORS, "content-type": "application/json" } });
  } catch (e) {
    return json({ error: { message: String((e as Error)?.message || e) } }, 500);
  }
});

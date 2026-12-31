// DLG HQ - seller auto follow-up plans run on their own (Dec 31, 2026). Damien approved: "It run on its own."
// Same rules as followups.js (the "Run now" button), but run by pg_cron every morning (sql/followup_cron.sql):
//   text  -> sent through Quo (seller plans from (704) 387-3482, buyer "B" plans from (980) 217-8806)
//   call / email / mail -> a task for Damien that day (emails are never sent automatically)
// Several mobile numbers: each text goes to the next one (see mobiles()); a reply from any of them stops the plan.
// Texts only Mon-Sat 9am-7pm Eastern, never on holidays, max 40 per run, one step per person per run.
// A plan stops when the person replies (any text back after enrolling), texts STOP (tagged Opted out),
// is tagged Sold / Listed / Not interested / DNC / Opted out, is marked not selling/dead, or the deal is dead/closed.
// Safe to leave open (no JWT): it only sends steps that are due, once per step (claimed before sending).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SELLER_FROM = "7043873482", BUYER_FROM = "9802178806", MAX_TEXTS = 40;
const BLOCK_TAGS = /^(sold|listed with agent|not interested|not selling|dnc|opted out|do not contact|do not text|wrong number)$/i;
const STOP_WORDS = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|remove me|take me off)\b/i;

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return k.default || Object.values(k)[0] as string; } catch { return ""; }
}
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const d10 = (p?: string | null) => String(p || "").replace(/\D/g, "").slice(-10);
const fill = (t: string, v: Record<string, string>) => String(t || "").replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");

function holiday(y: number, m: number, d: number) {
  if (["1-1", "7-4", "12-24", "12-25", "12-31"].includes(`${m}-${d}`)) return true;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (m === 5 && dow === 1 && d + 7 > 31) return true;
  if (m === 9 && dow === 1 && d <= 7) return true;
  if (m === 11 && dow === 4 && d >= 22 && d <= 28) return true;
  if (m === 11 && dow === 5 && d >= 23 && d <= 29) return true;
  if (m === 1 && dow === 1 && d >= 15 && d <= 21) return true;
  return false;
}
function etNow() {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value]));
  const hour = +(p.hour === "24" ? 0 : p.hour);
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${String(hour).padStart(2, "0")}:${p.minute}`, dow: p.weekday, hour, y: +p.year, m: +p.month, d: +p.day };
}
const etDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
function addDays(ymd: string, n: number) { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function firstName(l: any, fb?: string) {
  const f = (l?.first_name || "").trim() || String(l?.full_name || fb || "").trim().split(/\s+/)[0] || "";
  return /llc|inc|trust|estate|church|heirs/i.test(f) || !f ? "there" : f[0].toUpperCase() + f.slice(1).toLowerCase();
}

async function stopEnr(e: any, why: string, optOut = false) {
  await sb.from("followup_enrollments").update({ status: "stopped", stopped_why: why }).eq("id", e.id);
  if (optOut && e.lead_id) {
    const { data: l } = await sb.from("leads").select("tags").eq("id", e.lead_id).single();
    await sb.from("leads").update({ tags: [...new Set([...(l?.tags || []), "Opted out"])] }).eq("id", e.lead_id);
  }
  if (e.lead_id) await sb.from("activity").insert({ lead_id: e.lead_id, kind: "status", body: "Auto follow-up stopped (" + why + ")" });
}

// Dec 31, 2026 (Damien): skip-traced people often have several mobile numbers and he doesn't know which is best.
// The phone box number goes first, then phone2, then "- mobile" numbers in the deal notes (main contact's section only,
// skipping lines marked wrong/bad/disconnected). Each text goes to the next number in turn (max 3 numbers).
function mobiles(l: any, d: any): string[] {
  const out = [d10(l.phone), d10(l.phone2)];
  let notes = String((d && d.lead_id === l.id && d.notes) || "");
  const mc = notes.search(/MAIN CONTACT/i);
  if (mc >= 0) { const rest = notes.slice(mc + 12); const end = rest.search(/\n-{3,}|☎️/); notes = notes.slice(mc, mc + 12 + (end >= 0 ? end : rest.length)); }
  for (const line of notes.split("\n")) {
    if (!/mobile|cell|wireless/i.test(line) || /wrong|bad|disconnect|❌|not (him|her|them)|deceased/i.test(line)) continue;
    const m = line.match(/\(?(\d{3})\)?[\s.-]*(\d{3})[\s.-]*(\d{4})/); if (m) out.push(m[1] + m[2] + m[3]);
  }
  return [...new Set(out.filter(x => x.length === 10))].slice(0, 3);
}

async function quoSend(from: string, to: string, text: string) {
  const key = Deno.env.get("QUO_API_KEY");
  if (!key) throw new Error("QUO_API_KEY not set");
  const r = await fetch("https://api.quo.com/v1/messages", { method: "POST", headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({ content: text, from: "+1" + from, to: ["+1" + to] }) });
  if (!r.ok) throw new Error("Quo " + r.status + ": " + (await r.text()).slice(0, 200));
}

Deno.serve(async (req) => {
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const now = etNow();
  const textWindow = now.dow !== "Sun" && now.hour >= 9 && now.hour < 19 && !holiday(now.y, now.m, now.d);
  const rep: any = { when: now.ymd + " " + now.hm + " ET", dry, textWindow, texts: [], tasks: [], stopped: [], waiting: [], errors: [] };
  const { data: enr, error } = await sb.from("followup_enrollments").select("*, followup_plans(id,name,stop_on_reply)").eq("status", "active").order("started_at");
  if (error) return json({ error: error.message }, 500);
  if (!enr?.length) return json(rep);
  const planIds = [...new Set(enr.map((e: any) => e.plan_id))];
  const { data: steps } = await sb.from("followup_steps").select("*").in("plan_id", planIds).order("day").order("send_time");
  const leadIds = [...new Set(enr.map((e: any) => e.lead_id).filter(Boolean))];
  const { data: leads } = await sb.from("leads").select("id,full_name,first_name,last_name,phone,phone2,email,prop_address,county,status,tags,do_not_mail").in("id", leadIds);
  const L = Object.fromEntries((leads || []).map((l: any) => [l.id, l]));
  const dealIds = [...new Set(enr.map((e: any) => e.deal_id).filter(Boolean))];
  const { data: deals } = dealIds.length ? await sb.from("deals").select("id,buyer_id,lead_id,notes,status,property_label,properties(address,city)").in("id", dealIds) : { data: [] };
  const D = Object.fromEntries((deals || []).map((d: any) => [d.id, d]));
  const buyerIds = [...new Set((deals || []).map((d: any) => d.buyer_id).filter(Boolean))];
  const { data: buyers } = buyerIds.length ? await sb.from("buyers").select("id,name,company,phone,email").in("id", buyerIds) : { data: [] };
  const B = Object.fromEntries((buyers || []).map((b: any) => [b.id, b]));
  let sent = 0;
  for (const e of enr as any[]) {
    const plan = e.followup_plans || {}; const isBuyer = /^B/.test(plan.name || "");
    const l = L[e.lead_id] || {}; const d = D[e.deal_id] || {}; const who = isBuyer ? B[d.buyer_id] : null;
    const name = isBuyer ? (who?.name || who?.company || "buyer") : (l.full_name || [l.first_name, l.last_name].filter(Boolean).join(" ") || "contact");
    const st = (steps || []).filter((s: any) => s.plan_id === e.plan_id);
    const step = st[e.next_step];
    if (!step) { if (!dry) await sb.from("followup_enrollments").update({ status: "stopped", stopped_why: "finished" }).eq("id", e.id); rep.stopped.push(name + ": plan finished"); continue; }
    if (!isBuyer) {
      const blocked = (l.tags || []).find((t: string) => BLOCK_TAGS.test(t));
      const deadOk = /Cold/i.test(plan.name || "") && l.status === "dead";
      if (!deadOk && e.deal_id && (d.status === "lost" || d.status === "won" || !D[e.deal_id])) { if (!dry) await stopEnr(e, !D[e.deal_id] ? "deal deleted" : d.status === "won" ? "deal closed" : "deal dead"); rep.stopped.push(name + ": deal " + (d.status || "deleted")); continue; }
      if (["under_contract", "assigned", "closed"].includes(l.status)) { if (!dry) await stopEnr(e, "status " + l.status); rep.stopped.push(name + ": " + l.status); continue; }
      if (blocked || l.status === "not_selling" || (l.status === "dead" && !deadOk)) { if (!dry) await stopEnr(e, blocked ? "tagged " + blocked : "status " + l.status); rep.stopped.push(name + ": " + (blocked || l.status)); continue; }
    }
    const phs = isBuyer ? [d10(who?.phone)].filter(x => x.length === 10) : mobiles(l, d);
    const textIdx = st.slice(0, e.next_step).filter((s: any) => s.kind === "text").length;
    const ph = phs.length ? phs[textIdx % phs.length] : "";
    let iq = sb.from("messages").select("body,created_at").eq("direction", "in").gt("created_at", e.started_at);
    // messages.their_number is saved formatted, e.g. "(704) 506-2593", so match every common format, plus the lead itself
    const fm = phs.flatMap(x => [x, "+1" + x, `(${x.slice(0, 3)}) ${x.slice(3, 6)}-${x.slice(6)}`, `${x.slice(0, 3)}-${x.slice(3, 6)}-${x.slice(6)}`]);
    iq = fm.length ? iq.or(`their_number.in.(${fm.map(x => '"' + x + '"').join(",")})` + (e.lead_id && !isBuyer ? `,lead_id.eq.${e.lead_id}` : "")) : iq.eq("lead_id", e.lead_id);
    const { data: inbound } = await iq.order("created_at", { ascending: false }).limit(5);
    if (inbound?.length) {
      if (inbound.find((m: any) => STOP_WORDS.test(m.body || ""))) { if (!dry) await stopEnr(e, "texted STOP", !isBuyer); rep.stopped.push(name + ": texted STOP"); continue; }
      if (plan.stop_on_reply) { if (!dry) await stopEnr(e, "replied"); rep.stopped.push(name + ": replied"); continue; }
    }
    let due = addDays(etDate(e.started_at), step.day); const at = (step.send_time || "09:00").slice(0, 5);
    if (e.last_sent_at && e.next_step > 0 && st[e.next_step - 1]) { const g = addDays(etDate(e.last_sent_at), Math.max(1, step.day - st[e.next_step - 1].day)); if (g > due) due = g; }
    if (now.ymd < due || (now.ymd === due && now.hm < at)) { rep.waiting.push(`${name}: ${step.kind} on ${due} ${at}`); continue; }
    if (step.kind === "text" && (!textWindow || sent >= MAX_TEXTS)) { rep.waiting.push(`${name}: text waits`); continue; }
    const vars = { first_name: isBuyer ? firstName(null, who?.name) : firstName(l),
      last_name: isBuyer ? "" : (l.last_name || String(l.full_name || "").replace(/\s*(&|and)\s.*$/i, "").trim().split(/\s+/).pop() || ""),
      contact_name: name, property_address: d.properties?.address || l.prop_address || d.property_label || "your property", county_name: l.county || "" };
    if (dry) { rep[step.kind === "text" ? "texts" : "tasks"].push(`${name}: ${step.kind}`); continue; }
    const { data: claim } = await sb.from("followup_enrollments").update({ last_attempt_at: new Date().toISOString(), next_step: e.next_step + 1 })
      .eq("id", e.id).eq("next_step", e.next_step).eq("status", "active").select("id");
    if (!claim?.length) continue;
    let what = "";
    try {
      if (step.kind === "text") {
        if (!ph) throw new Error("no phone number");
        let text = fill(step.body, vars).trim();
        if (!/dominion land group/i.test(text)) text += " - Damien with Dominion Land Group";
        if (!/reply stop to unsubscribe/i.test(text)) text = text.replace(/\s+$/, "") + " Reply STOP to unsubscribe.";
        await quoSend(isBuyer ? BUYER_FROM : SELLER_FROM, ph, text);
        sent++; what = 'text sent - "' + text + '"'; rep.texts.push(name);
      } else {
        const title = step.kind === "call" ? `Call ${name}${ph ? " " + ph : ""} - ${step.body || plan.name}`
          : step.kind === "email" ? `Send follow-up email to ${name}: "${fill(step.subject, vars)}"`
          : `Add ${name} to next mail batch - letter: ${step.body}`;
        if (!(step.kind === "mail" && !isBuyer && l.do_not_mail)) await sb.from("tasks").insert({ lead_id: e.lead_id, deal_id: e.deal_id, title, due_at: now.ymd });
        what = step.kind + " task created"; rep.tasks.push(name + ": " + step.kind);
      }
      const last = e.next_step + 1 >= st.length;
      await sb.from("followup_enrollments").update({ last_sent_at: new Date().toISOString(), last_error: null, ...(last ? { status: "stopped", stopped_why: "finished" } : {}) }).eq("id", e.id);
      if (e.lead_id) await sb.from("activity").insert({ lead_id: e.lead_id, kind: "note", body: `Auto follow-up (${plan.name}): ${what}` });
    } catch (err) {
      rep.errors.push(`${name}: ${(err as Error).message}`);
      await sb.from("followup_enrollments").update({ next_step: e.next_step, last_error: String((err as Error).message).slice(0, 300) }).eq("id", e.id);
    }
  }
  return json(rep);
});

// DLG HQ - buyer's agent follow-ups (Dec 13, 2026). Damien approved automatic sends.
// Run twice an hour by pg_cron (sql/agent_drip.sql). Weekdays 9am-6pm Eastern only. Max 25 sends per run.
// Agents get enrolled from Damien's dialer when he texts or emails them. Nudges: day 3, 7, 14 after that first contact.
// Texts: from (980) 217-8806 through Quo (QUO_API_KEY). Emails: Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD secrets).
// Safe to leave open (no JWT): it only ever sends nudges that are due, once per step.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.13";

const FROM_PHONE = "+19802178806";
const LINE = "(980) 217-8806";
const LINK = "dominionlandgroup.land/buybox";
const DAYS = [3, 7, 14];
const MAX_PER_RUN = 25;

function serviceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return k.default || Object.values(k)[0] as string; } catch { return ""; }
}
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
const d10 = (p?: string | null) => (p || "").replace(/\D/g, "").slice(-10);

function text(step: number, first: string, area: string) {
  const hi = `Hi ${first || "there"}, this is Damien with Dominion Land Group.`;
  const end = "Reply STOP to unsubscribe";
  return [
    `${hi} 👋 Quick nudge: any builder clients looking for lots${area ? " around " + area : ""}? I pay 2.5% to the buyer's agent at closing. Buy box: ${LINK} ${end}`,
    `${hi} 🏗️ I find off-market lots for builders every week. If a client needs lots, send them my buy box and I'll start hunting: ${LINK} ${end}`,
    `${hi} 🙋 Last note from me. If you ever have a builder who needs lots, I'd love to earn your business: ${LINK} ${end}`,
  ][step];
}
function email(step: number, first: string, area: string, from: string) {
  const n = first || "there", sig = `\n\nDamien Dupee\nDominion Land Group\n${LINE}\n${from}`;
  return [
    { sub: `👋 Quick nudge, ${n}: any builders hunting for lots?`, body: `Hi ${n},\n\nJust floating my last note back to the top of your inbox. 🙂\n\nIf any of your builders are looking for lots${area ? " around " + area : ""}, I'd love to help. If one of them buys a lot I bring, I pay 2.5% to your brokerage at closing.\n\n2-minute buy box: ${LINK}${sig}` },
    { sub: `🏗️ Lots for your builders (2.5% to you)`, body: `Hi ${n},\n\nI know your inbox is busy, so I'll keep this short. 🙏\n\nI find off-market lots for builders every week. If you have a builder client who needs lots, send them my buy box and I'll start looking: ${LINK}\n\nYou get 2.5% at closing when they buy one I bring.${sig}` },
    { sub: `🙋 I'd love to earn your business, ${n}`, body: `Hi ${n},\n\nLast note from me, I promise. 😄\n\nIf you ever have a builder looking for lots, I'd love to earn your business. My buy box is here whenever you need it: ${LINK}\n\nThanks, and have a great week!${sig}` },
  ][step];
}

function inHours(now = new Date()) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  const h = Number(p.hour) % 24;
  return !["Sat", "Sun"].includes(p.weekday) && h >= 9 && h < 18;
}

const STOP_OUTCOMES = /Has builders|Replied to email|Not interested|Wrong number/;
async function stopReason(d: any): Promise<[string, string] | null> {
  // Damien logged an answer in his dialer
  const { data: lg } = await sb.from("hub_targets").select("data").eq("key", "damien_dialer_log_v1").maybeSingle();
  const h = (lg?.data || {})["a" + d.mls_id] || [];
  const hit = h.filter((x: any) => !x.type && x.at >= d.enrolled_at && STOP_OUTCOMES.test(x.outcome || "")).pop();
  if (hit) return ["replied", "Dialer: " + hit.outcome];
  const ph = d10(d.phone);
  if (ph) {
    const { data: inMsg } = await sb.from("messages").select("body,channel").eq("their_number", ph).eq("direction", "in").gte("created_at", d.enrolled_at).order("created_at", { ascending: false }).limit(1);
    if (inMsg?.length) {
      const b = String(inMsg[0].body || "").trim();
      if (inMsg[0].channel === "sms" && /^\s*(stop|unsubscribe|cancel|end|quit|stop all)\b/i.test(b)) return ["stopped", "Texted STOP"];
      return ["replied", (inMsg[0].channel === "call" ? "Called back" : "Texted back: " + b.slice(0, 100))];
    }
    const { data: sup } = await sb.from("suppression").select("phone").ilike("phone", "%" + ph.slice(-4) + "%").limit(20);
    if ((sup || []).some((x: any) => d10(x.phone) === ph)) return ["stopped", "On the suppression list"];
  }
  // the other channel already got an answer
  const { data: sib } = await sb.from("agent_drip").select("status,stop_reason").eq("mls_id", d.mls_id).neq("id", d.id).in("status", ["replied", "stopped"]).limit(1);
  if (sib?.length) return [sib[0].status, sib[0].stop_reason || sib[0].status];
  return null;
}

Deno.serve(async (req) => {
  const check = new URL(req.url).searchParams.get("check") === "1";
  // Self-test: ?selftest=1 sends one test email from GMAIL_USER to GMAIL_USER (only ever to Damien's own address)
  if (new URL(req.url).searchParams.get("selftest") === "1") {
    const u = Deno.env.get("GMAIL_USER"), pw = Deno.env.get("GMAIL_APP_PASSWORD");
    if (!u || !pw) return json({ ok: false, error: "GMAIL_USER / GMAIL_APP_PASSWORD not set" });
    try {
      const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: u, pass: pw.replace(/\s+/g, "") } });
      await t.sendMail({ from: `Damien Dupee <${u}>`, to: u, subject: "✅ DLG agent follow-ups: test email", text: "If you're reading this, automatic agent follow-up emails are set up and working.\n\nDLG HQ" });
      return json({ ok: true, sent_to: u });
    } catch (e) { return json({ ok: false, error: String((e as any)?.message || e) }); }
  }
  if (!inHours() && !check) return json({ ok: true, skipped: "outside weekday 9-6 Eastern" });
  const quoKey = Deno.env.get("QUO_API_KEY");
  const gUser = Deno.env.get("GMAIL_USER"), gPass = Deno.env.get("GMAIL_APP_PASSWORD");
  const mailer = gUser && gPass ? nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: gUser, pass: gPass.replace(/\s+/g, "") } }) : null;

  const { data: due, error } = await sb.from("agent_drip").select("*").in("status", ["active", "waiting"]).lte("next_at", new Date().toISOString()).order("next_at").limit(MAX_PER_RUN);
  if (error) return json({ error: error.message }, 500);
  const out: any[] = [];
  for (const d of due || []) {
    const stop = await stopReason(d);
    if (stop) { await sb.from("agent_drip").update({ status: stop[0], stop_reason: stop[1] }).eq("id", d.id); out.push({ id: d.id, stopped: stop[1] }); continue; }
    if (d.step >= DAYS.length) { await sb.from("agent_drip").update({ status: "done", stop_reason: "All 3 nudges sent" }).eq("id", d.id); continue; }
    if (d.channel === "email" && !mailer) { if (d.status !== "waiting") await sb.from("agent_drip").update({ status: "waiting", last_error: "Gmail not connected yet" }).eq("id", d.id); continue; }
    if (d.channel === "text" && !quoKey) continue;
    if (check) { out.push({ id: d.id, channel: d.channel, would_send: d.step + 1 }); continue; }
    const { data: claimed } = await sb.from("agent_drip").update({ step: d.step + 1, last_sent_at: new Date().toISOString(), status: "active" }).eq("id", d.id).eq("step", d.step).select("id");
    if (!claimed?.length) continue;
    let ok = false, err: string | null = null, subject: string | null = null, body = "";
    try {
      if (d.channel === "text") {
        body = text(d.step, (d.first_name || "").trim(), (d.area || "").trim());
        const res = await fetch("https://api.quo.com/v1/messages", { method: "POST", headers: { Authorization: quoKey!, "Content-Type": "application/json" }, body: JSON.stringify({ content: body, from: FROM_PHONE, to: ["+1" + d10(d.phone)] }) });
        const r = await res.json().catch(() => ({})); ok = res.ok; err = res.ok ? null : (r?.message || `Quo error ${res.status}`);
      } else {
        const m = email(d.step, (d.first_name || "").trim(), (d.area || "").trim(), gUser!); subject = m.sub; body = m.body;
        await mailer!.sendMail({ from: `Damien Dupee <${gUser}>`, to: d.email, subject, text: body }); ok = true;
      }
    } catch (e) { ok = false; err = String((e as any)?.message || e); }
    await sb.from("agent_drip_log").insert({ drip_id: d.id, channel: d.channel, step: d.step + 1, subject, body, ok, error: err });
    const next = d.step + 1 < DAYS.length ? new Date(new Date(d.enrolled_at).getTime() + DAYS[d.step + 1] * 86400000).toISOString() : null;
    if (ok) await sb.from("agent_drip").update(next ? { next_at: next, last_error: null } : { status: "done", stop_reason: "All 3 nudges sent", next_at: null, last_error: null }).eq("id", d.id);
    else await sb.from("agent_drip").update({ status: "error", last_error: err, step: d.step }).eq("id", d.id);
    out.push({ id: d.id, channel: d.channel, step: d.step + 1, ok, error: err });
  }
  return json({ ok: true, ran: out.length, out, gmail: !!mailer });
});

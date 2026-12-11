// Prüft, ob sich eine Webseite auf dem Infoboard einbetten lässt
// (Wunsch Patrick, 29. Oktober 2026: „im Infoboard auch Webseiten anzeigen“).
//
// Viele Seiten verbieten das Einbetten mit X-Frame-Options oder der
// Content-Security-Policy (frame-ancestors). Der Browser verrät das der
// App nicht, er zeigt nur ein leeres Feld. Der Server darf die Antwort
// lesen und sagt der App nur Ja oder Nein mit dem Grund, nie den Inhalt.
//
// Nur mit Anmeldung eines aktiven Kontos, nur http und https, nur
// Adressen im Internet: interne Adressen (Firmennetz, Server selbst)
// sind gesperrt, auch über Weiterleitungen (Sicherheitsbericht 11.12.2026).

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const antwort = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

// frame-ancestors erlaubt das Einbetten bei uns nur mit * oder unserer Adresse
const UNSERE = ["https://hofertool.github.io", "hofertool.github.io", "https:", "*"];

function sperre(h: Headers): string | null {
  const xfo = (h.get("x-frame-options") || "").toLowerCase();
  if (xfo.includes("deny") || xfo.includes("sameorigin")) return "X-Frame-Options: " + xfo.trim();
  const csp = h.get("content-security-policy") || "";
  const fa = csp.split(";").map((s) => s.trim()).find((s) => s.toLowerCase().startsWith("frame-ancestors"));
  if (fa) {
    const quellen = fa.split(/\s+/).slice(1);
    if (!quellen.some((q) => UNSERE.includes(q.replace(/\/$/, "")))) return "frame-ancestors " + quellen.join(" ");
  }
  return null;
}


// ---------- Anmeldung prüfen ----------
// Das Gateway lässt auch den öffentlichen Schlüssel durch; darum hier
// selbst prüfen, ob ein angemeldetes, aktives Konto fragt.
async function angemeldet(req: Request): Promise<boolean> {
  const basis = Deno.env.get("SUPABASE_URL");
  const auth = req.headers.get("authorization") || "";
  const apikey = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!basis || !/^bearer\s+ey/i.test(auth)) return false;
  try {
    const r = await fetch(basis + "/rest/v1/rpc/konto_aktiv", {
      method: "POST",
      headers: { authorization: auth, apikey, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5000),
    });
    return r.ok && (await r.json()) === true;
  } catch {
    return false;
  }
}

// ---------- Interne Adressen sperren ----------
function ipv4Intern(ip: string): boolean {
  const t = ip.split(".").map(Number);
  if (t.length !== 4 || t.some((x) => !(x >= 0 && x <= 255))) return true;
  const [a, b] = t;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function ipv6Intern(ip: string): boolean {
  const x = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (x === "::" || x === "::1") return true;
  const v4 = x.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) return ipv4Intern(v4[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x) || x.startsWith("::ffff:");
}
async function intern(url: URL): Promise<boolean> {
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")
    || host.endsWith(".internal") || host.endsWith(".lan") || !host.includes(".") && !host.includes(":")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return ipv4Intern(host);
  if (host.includes(":")) return ipv6Intern(host);
  const ips: string[] = [];
  for (const art of ["A", "AAAA"] as const) {
    try { ips.push(...(await Deno.resolveDns(host, art))); } catch { /* keine Einträge */ }
  }
  if (!ips.length) return true;
  return ips.some((ip) => ip.includes(":") ? ipv6Intern(ip) : ipv4Intern(ip));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (!(await angemeldet(req))) return antwort({ fehler: "nicht angemeldet" }, 401);
  let url: URL;
  try {
    const { adresse } = await req.json();
    url = new URL(String(adresse));
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
  } catch {
    return antwort({ fehler: "Keine gültige Adresse" }, 400);
  }
  try {
    // Weiterleitungen selbst folgen, damit jede Station geprüft wird
    let r: Response | null = null;
    for (let i = 0; i < 6; i++) {
      if (await intern(url)) return antwort({ fehler: "Interne Adressen sind gesperrt" }, 400);
      r = await fetch(url, {
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36" },
        signal: AbortSignal.timeout(8000),
      });
      const weiter = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
      if (!weiter) break;
      r.body?.cancel();
      url = new URL(weiter, url);
      if (url.protocol !== "https:" && url.protocol !== "http:") return antwort({ fehler: "Keine gültige Adresse" }, 400);
    }
    if (!r) throw new Error("keine Antwort");
    const grund = sperre(r.headers);
    r.body?.cancel();
    return antwort({ erreichbar: r.ok, status: r.status, einbettbar: !grund, grund, https: url.protocol === "https:" });
  } catch (e) {
    return antwort({ erreichbar: false, einbettbar: null, grund: String(e && (e as Error).message || e) });
  }
});

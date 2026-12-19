// Julie portable fallback node (Ajju 2026-12-19: not only Cloudflare —
// Julie herself sets up free servers on other clouds, no card, no
// payment). One fetch-handler core, runs on Deno Deploy / Vercel /
// Netlify Functions / Render / Hugging Face Spaces (Node) / any
// fetch-style runtime. Static-only clouds (GitHub Pages) serve the
// generated health files instead — see julie-node-static.mjs.
//
// Honesty rules (same as primary): health-state does a real
// write+readback probe and answers 503 when the store is dead;
// /api/chat proxies to the first HEALTHY pool server and answers an
// honest 503 when none is reachable — never a fake reply.
export const JULIE_NODE_VERSION = "2026-12-19-multicloud-1";
const mem = new Map();
const store = {
  async put(k, v) {
    if (globalThis.Deno && Deno.openKv) { const kv = await Deno.openKv(); await kv.set([k], v); return; }
    mem.set(k, v);
  },
  async get(k) {
    if (globalThis.Deno && Deno.openKv) { const kv = await Deno.openKv(); const r = await kv.get([k]); return r && r.value; }
    return mem.get(k);
  },
};
function env(name) {
  try { if (globalThis.Deno && Deno.env) return Deno.env.get(name) || ""; } catch {}
  try { return (globalThis.process && process.env && process.env[name]) || ""; } catch { return ""; }
}
const provider = () => env("JULIE_PROVIDER") || "portable";
const poolBases = () => String(env("JULIE_POOL") || "").split(",").map(s => s.trim().replace(/\/+$/, "")).filter(Boolean);
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function julieNodeFetch(req) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (p === "/api/health" || p === "/health") return json({ ok: true, provider: provider(), version: JULIE_NODE_VERSION });
  if (p === "/api/version") return json({ ok: true, version: JULIE_NODE_VERSION, provider: provider() });
  if (p === "/api/health-state") {
    try {
      const probe = "probe-" + Date.now();
      await store.put("__health_probe", probe);
      const back = await store.get("__health_probe");
      if (back !== probe) return json({ ok: false, state: false, provider: provider() }, 503);
      return json({ ok: true, state: true, provider: provider(), version: JULIE_NODE_VERSION });
    } catch { return json({ ok: false, state: false, provider: provider() }, 503); }
  }
  if (p === "/api/chat" && req.method === "POST") {
    // Auto-shift: try pool servers in order, skip quota-dead/unhealthy,
    // first healthy one answers. This is the cross-cloud fallback:
    // primary (Cloudflare) quota-dead -> this node forwards to the
    // next healthy server; user sees one continuous Julie.
    const body = await req.text();
    const bases = poolBases();
    if (!bases.length) return json({ ok: false, error: "no_upstream_pool", provider: provider() }, 503);
    let lastErr = "";
    for (const base of bases) {
      try {
        const h = await fetch(base + "/health-state", { signal: AbortSignal.timeout(6000) }).catch(() => null);
        if (!h || !h.ok) { lastErr = base + " unhealthy"; continue; }
        const r = await fetch(base + "/chat", { method: "POST", headers: { "content-type": "application/json", authorization: req.headers.get("authorization") || "" }, body, signal: AbortSignal.timeout(60000) });
        if (r.status >= 500) { lastErr = base + " " + r.status; continue; }
        return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "x-julie-served-by": base } });
      } catch (e) { lastErr = base + " " + String((e && e.message) || e).slice(0, 80); }
    }
    return json({ ok: false, error: "all_pool_servers_down", detail: lastErr, provider: provider() }, 503);
  }
  if (p === "/" || p === "/index.html")
    return new Response(`<!doctype html><meta charset=utf-8><title>Julie</title><body style="font-family:sans-serif;padding:24px"><h1>Julie</h1><p>Julie server (${provider()}) running.</p><p><a href="/api/health-state">health</a></p>`, { headers: { "content-type": "text/html; charset=utf-8" } });
  return json({ ok: false, error: "not_found", provider: provider() }, 404);
}

// Runtime entries (only one fires per platform):
try { if (globalThis.Deno && Deno.serve) Deno.serve(julieNodeFetch); } catch {}
export default julieNodeFetch;

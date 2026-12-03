"use strict";
/* Julie host failover — ordered pool of up to 4 server endpoints.
   Ajju's order (2026-12-03): when the main server's limit ends, Julie
   must auto-shift to a backup server and keep working, across at least
   4 servers, returning to the primary when it is healthy again.

   A "server" is one Julie Worker deployment (its own Cloudflare
   account + state). A server may have more than one "door" (base URL)
   — the primary's second door is this origin's /api proxy to the SAME
   Worker, which is a network door, not a backup server.

   Failure = network error, timeout, HTTP >= 500, or a Cloudflare
   1101-style error page. An HTTP 4xx is an ANSWER (e.g. 401 = this
   server needs its own login), never a failover trigger.
   Loaded before app.js; also require()-able by the Node test rig. */
(function (root) {
  function normBase(b) {
    b = String(b || "").trim();
    if (!b) return "";
    return b.replace(/\/+$/, "");
  }
  function normServers(list) {
    const out = [];
    const seenBase = new Set();
    for (const s of Array.isArray(list) ? list : []) {
      if (!s || out.length >= 4) continue;
      const bases = [];
      for (const b of Array.isArray(s.bases) ? s.bases : [s.base]) {
        const nb = normBase(b);
        if (nb && !seenBase.has(nb)) { seenBase.add(nb); bases.push(nb); }
      }
      if (!bases.length) continue;
      out.push({ id: String(s.id || ("server" + (out.length + 1))).slice(0, 40), name: String(s.name || ("Server " + (out.length + 1))).slice(0, 60), bases });
    }
    return out;
  }
  function isFailoverStatus(status) { return status >= 500; }
  async function bodySays1101(r) {
    try {
      const c = typeof r.clone === "function" ? r.clone() : null;
      if (!c || typeof c.text !== "function") return false;
      const txt = await c.text();
      return /1101|worker threw exception|error code: 1101/i.test(txt || "");
    } catch { return false; }
  }

  function createJulieApiPool(opts) {
    opts = opts || {};
    const fetchImpl = opts.fetchImpl || ((...a) => fetch(...a));
    const now = opts.now || (() => Date.now());
    const storage = opts.storage || null; // {get(k), set(k,v)} string values
    const onStatus = typeof opts.onStatus === "function" ? opts.onStatus : () => {};
    const timeoutMs = opts.timeoutMs || 20000;
    const probeMs = opts.probeMs || 300000; // primary re-check at most every 5 min while on a backup
    const cooldownBaseMs = opts.cooldownBaseMs || 30000;
    const cooldownCapMs = opts.cooldownCapMs || 600000;
    let servers = normServers(opts.servers);
    let activeIdx = 0;
    let lastProbe = 0;
    const fail = {}; // serverId -> {count, until}
    try {
      const saved = storage && storage.get("active");
      const i = servers.findIndex(s => s.id === saved);
      if (i > 0) activeIdx = i;
    } catch {}

    function persist() { try { storage && storage.set("active", servers[activeIdx] ? servers[activeIdx].id : ""); } catch {} }
    function setActive(i, why) {
      if (i === activeIdx) { persist(); return; }
      const from = servers[activeIdx];
      activeIdx = i;
      persist();
      onStatus({ type: i === 0 ? "return-primary" : "shift", from: from ? from.id : "", to: servers[i] ? servers[i].id : "", name: servers[i] ? servers[i].name : "", why: why || "" });
    }
    function markFail(server, reason) {
      const f = fail[server.id] || { count: 0, until: 0 };
      f.count += 1;
      f.until = now() + Math.min(cooldownBaseMs * Math.pow(2, f.count - 1), cooldownCapMs);
      f.reason = String(reason || "").slice(0, 80);
      fail[server.id] = f;
      return f;
    }
    function markOk(server) { delete fail[server.id]; }
    async function fetchWithTimeout(url, o) {
      let c = null, tm = null;
      const oo = { ...(o || {}) };
      if (typeof AbortController !== "undefined" && !oo.signal) { c = new AbortController(); oo.signal = c.signal; tm = setTimeout(() => { try { c.abort(); } catch {} }, timeoutMs); }
      try { return await fetchImpl(url, oo); } finally { if (tm) clearTimeout(tm); }
    }
    async function probe(server) {
      // health-state touches the server's state store (one cheap read),
      // so a quota-dead primary is NOT "healthy" even though its plain
      // /health stays green. Older servers without the route fall back
      // to /health.
      for (const p of ["health-state", "health"]) {
        for (const base of server.bases) {
          try {
            const r = await fetchWithTimeout(base + "/" + p, { cache: "no-store" });
            if (r && r.status < 500) {
              if (p === "health-state") {
                try { const d = await r.clone().json(); if (d && d.ok === true) return true; } catch {}
                continue;
              }
              return !!r.ok;
            }
          } catch {}
        }
      }
      return false;
    }
    async function maybeReturnPrimary() {
      if (activeIdx === 0 || !servers.length) return;
      if (now() - lastProbe < probeMs) return;
      lastProbe = now();
      if (await probe(servers[0])) { markOk(servers[0]); setActive(0, "primary healthy"); }
    }
    function buildOrder() {
      const idxs = servers.map((_, i) => i);
      const rotated = idxs.slice(activeIdx).concat(idxs.slice(0, activeIdx));
      const ready = rotated.filter(i => !(fail[servers[i].id] && fail[servers[i].id].until > now()));
      return ready.length ? ready : rotated; // all cooling down: try anyway, in order
    }
    async function request(path, o) {
      if (!servers.length) { const e = new Error("net"); e.attempts = []; throw e; }
      await maybeReturnPrimary();
      const startIdx = activeIdx;
      const attempts = [];
      for (const i of buildOrder()) {
        const server = servers[i];
        let serverReason = "";
        for (const base of server.bases) {
          try {
            const r = await fetchWithTimeout(base + "/" + path, o);
            if (isFailoverStatus(r.status) || (r.status >= 400 && await bodySays1101(r))) {
              serverReason = "http " + r.status;
              attempts.push({ server: server.id, base, reason: serverReason });
              continue; // next door of the same server, then next server
            }
            markOk(server);
            setActive(i, attempts.length ? "shifted after failure" : "");
            return { response: r, server, base, shifted: i !== startIdx, attempts };
          } catch (e) {
            serverReason = "unreachable";
            attempts.push({ server: server.id, base, reason: serverReason });
          }
        }
        markFail(server, serverReason);
        onStatus({ type: "server-down", server: server.id, name: server.name, reason: serverReason });
      }
      const err = new Error("net");
      err.attempts = attempts;
      onStatus({ type: "all-down", attempts });
      throw err;
    }
    function setServers(list) {
      const next = normServers(list);
      if (!next.length) return false;
      const curId = servers[activeIdx] ? servers[activeIdx].id : "";
      servers = next;
      const i = servers.findIndex(s => s.id === curId);
      activeIdx = i >= 0 ? i : 0;
      persist();
      return true;
    }
    function getState() {
      return {
        activeId: servers[activeIdx] ? servers[activeIdx].id : "",
        activeName: servers[activeIdx] ? servers[activeIdx].name : "",
        usingBackup: activeIdx > 0,
        servers: servers.map((s, i) => ({ id: s.id, name: s.name, bases: s.bases.slice(), active: i === activeIdx, down: !!(fail[s.id] && fail[s.id].until > now()), reason: (fail[s.id] && fail[s.id].reason) || "" })),
      };
    }
    return { request, probe, setServers, getState, _fail: fail };
  }

  root.createJulieApiPool = createJulieApiPool;
  root.normJulieServers = normServers;
  if (typeof module !== "undefined" && module.exports) module.exports = { createJulieApiPool, normServers };
})(typeof window !== "undefined" ? window : globalThis);

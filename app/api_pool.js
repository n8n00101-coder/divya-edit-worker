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
      if (!s || out.length >= 6) continue; // primary + up to 5 backups (Ajju 2026-12-06)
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
    const probeCacheMs = opts.probeCacheMs || 60000; // v156: probes touch the state store — cache them, never probe per call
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
    function markFail(server, reason, kind) {
      const f = fail[server.id] || { count: 0, until: 0 };
      f.count += 1;
      f.until = now() + Math.min(cooldownBaseMs * Math.pow(2, f.count - 1), cooldownCapMs);
      f.reason = String(reason || "").slice(0, 80);
      f.kind = kind || "network"; // v156: server/serverLimit vs network — drives truthful UI text + hard stop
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
    const probeCache = {}; // serverId -> {at, res}
    async function probeDetail(server, force) {
      // health-state touches the server's state store (one cheap read),
      // so a quota-dead primary is NOT "healthy" even though its plain
      // /health stays green. v156: classify WHY — a 503 from
      // health-state means the state store itself is down (free quota
      // exhausted) = "serverLimit"; other 5xx = "server"; no HTTP
      // answer at all = "network". Cached 60s: a probe costs a state
      // read, and probing on every call is part of how the quota died.
      const hit = probeCache[server.id];
      if (!force && hit && now() - hit.at < probeCacheMs) return hit.res;
      let sawServer = false;
      for (const base of server.bases) {
        try {
          const r = await fetchWithTimeout(base + "/health-state", { cache: "no-store" });
          if (r && r.status === 503) { const res = { ok: false, kind: "serverLimit" }; probeCache[server.id] = { at: now(), res }; return res; }
          if (r && r.status < 500) {
            try { const d = await r.clone().json(); if (d && d.ok === true) { const res = { ok: true, kind: "ok" }; probeCache[server.id] = { at: now(), res }; return res; } } catch {}
            continue;
          }
          if (r) sawServer = true;
        } catch {}
      }
      // Older servers without health-state fall back to /health.
      for (const base of server.bases) {
        try {
          const r = await fetchWithTimeout(base + "/health", { cache: "no-store" });
          if (r && r.ok) { const res = { ok: true, kind: "ok" }; probeCache[server.id] = { at: now(), res }; return res; }
          if (r && r.status >= 500) sawServer = true;
        } catch {}
      }
      const res = { ok: false, kind: sawServer ? "server" : "network" };
      probeCache[server.id] = { at: now(), res };
      return res;
    }
    async function probe(server) { return (await probeDetail(server)).ok; }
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
      return { rotated, ready };
    }
    async function request(path, o) {
      if (!servers.length) { const e = new Error("net"); e.attempts = []; e.kind = "network"; throw e; }
      await maybeReturnPrimary();
      const startIdx = activeIdx;
      const attempts = [];
      const { rotated, ready } = buildOrder();
      if (!ready.length) {
        // v156 HARD STOP: every server is in cooldown after a SERVER-side
        // failure (500/1101/quota). Do not fetch again until cooldown
        // ends — retrying a quota-dead server on every tap is what burns
        // the free quota. Network-only failures may still retry.
        const kinds = rotated.map(i => (fail[servers[i].id] || {}).kind || "");
        if (kinds.some(k => k === "server" || k === "serverLimit")) {
          const err = new Error("net");
          err.attempts = [];
          err.kind = kinds.includes("serverLimit") ? "serverLimit" : "server";
          err.hardStop = true;
          onStatus({ type: "all-down", attempts, kind: err.kind, hardStop: true });
          throw err;
        }
      }
      for (const i of (ready.length ? ready : rotated)) {
        const server = servers[i];
        let serverReason = "", serverKind = "network";
        for (const base of server.bases) {
          try {
            const r = await fetchWithTimeout(base + "/" + path, o);
            const is1101 = r.status >= 400 && await bodySays1101(r);
            if (isFailoverStatus(r.status) || is1101) {
              serverReason = "http " + r.status;
              serverKind = (is1101 || r.status === 503) ? "serverLimit" : "server";
              attempts.push({ server: server.id, base, reason: serverReason, kind: serverKind });
              continue; // next door of the same server, then next server
            }
            markOk(server);
            setActive(i, attempts.length ? "shifted after failure" : "");
            return { response: r, server, base, shifted: i !== startIdx, attempts };
          } catch (e) {
            serverReason = "unreachable";
            attempts.push({ server: server.id, base, reason: serverReason, kind: "network" });
          }
        }
        markFail(server, serverReason, serverKind);
        onStatus({ type: "server-down", server: server.id, name: server.name, reason: serverReason, kind: serverKind });
      }
      const err = new Error("net");
      err.attempts = attempts;
      err.kind = attempts.some(a => a.kind === "serverLimit") ? "serverLimit" : attempts.some(a => a.kind === "server") ? "server" : "network";
      if (err.kind === "server") {
        // One cached probe tells a quota-dead state store (503) from a
        // generic 500, so the UI can name the real cause.
        try { const pd = await probeDetail(servers[0]); if (pd.kind === "serverLimit") err.kind = "serverLimit"; } catch {}
      }
      onStatus({ type: "all-down", attempts, kind: err.kind });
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
        servers: servers.map((s, i) => ({ id: s.id, name: s.name, bases: s.bases.slice(), active: i === activeIdx, down: !!(fail[s.id] && fail[s.id].until > now()), reason: (fail[s.id] && fail[s.id].reason) || "", kind: (fail[s.id] && fail[s.id].kind) || "" })),
      };
    }
    return { request, probe, probeDetail, setServers, getState, _fail: fail };
  }

  root.createJulieApiPool = createJulieApiPool;
  root.normJulieServers = normServers;
  if (typeof module !== "undefined" && module.exports) module.exports = { createJulieApiPool, normServers };
})(typeof window !== "undefined" ? window : globalThis);

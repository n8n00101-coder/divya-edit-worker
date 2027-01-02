"use strict";
/* Julie host failover — CYCLE pool (Ajju 2026-12-07): 1 primary + 6
   backup servers, and when all 6 are limit-dead Julie auto-adds 3
   extra servers herself (up to 10 servers total). When one server's
   limit ends, shift to the next healthy server and keep rotating
   through all of them; when the first server's limit resets, cycle
   back to the first and keep rotating. A limit-dead server stays OUT
   of rotation until a probe proves it healthy again — cooldown expiry
   alone never readmits it. When every server is limit-dead the pool
   emits one "pool-exhausted" event so the app can auto-add servers.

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
      if (!s || out.length >= 10) continue; // primary + up to 9 backups: 6 normal + 3 auto-add (Ajju 2026-12-07)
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
  /* v220 session law (pure, rig-tested): an automatic logout needs ALL
     of these — HTTP 401, the server explicitly saying the session is
     invalid, a token actually sent to THAT server, its state store
     proven healthy by a strict probe, and the session older than the
     KV eventual-consistency grace. Network/DNS/timeout/5xx, a missing
     token, another server's token, or a just-issued session can NEVER
     end a saved login. issuedAt 0 = pre-v220 session (already old). */
  function shouldEndJulieSession(x) {
    x = x || {};
    if (x.status !== 401 || x.sessionInvalid !== true || !x.tokenSent || x.stateHealthy !== true) return false;
    const at = +x.issuedAt || 0, nowMs = +x.now || Date.now();
    return !at || nowMs - at >= 90000;
  }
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
    const probeCacheMs = opts.probeCacheMs || 300000; // self-safety burn cut: probe 5min cache // v156: probes touch the state store — cache them, never probe per call
    let servers = normServers(opts.servers);
    let activeIdx = 0;
    let lastProbe = 0;
    let lastSelfProbe = 0; // self-safety active check, revive probe tho kalavakudadhu
    const fail = {}; // serverId -> {count, until}
    const limitDead = {}; // serverId -> {at, reason}: limit ended (serverLimit kind); out of rotation until a probe proves healthy
    let exhaustedNotified = false; // pool-exhausted event fires once per episode
    const probeCache = {}; // serverId -> {at, res} — cleared by markOk, so a revived server is never misread from a stale probe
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
      if (f.kind === "serverLimit") limitDead[server.id] = { at: now(), reason: f.reason }; // cycle rule: a limit-dead server stays out until a probe proves it healthy
      return f;
    }
    function markOk(server) { delete fail[server.id]; delete limitDead[server.id]; exhaustedNotified = false; delete probeCache[server.id]; }
    function allLimitDead() { return servers.length > 0 && servers.every(s => limitDead[s.id]); }
    function maybeEmitExhausted(allDown) {
      // jan2 Ajju order: limit ayithe wait/report kaadhu, instant
      // shift, workout avvakapothe instant ga inko server add.
      // Mundhu emit only when EVERY server limitDead — network/500
      // all-down ki auto-add trigger eppudu fire avvaledhu, app wait
      // chesedhi. Ippudu anni servers try chesi fail aithe (kind
      // edaina) okkasari pool-exhausted fire avuthundhi.
      if ((!allLimitDead() && !allDown) || exhaustedNotified) return;
      exhaustedNotified = true;
      onStatus({ type: "pool-exhausted", kind: "serverLimit", servers: servers.length });
    }
    async function fetchWithTimeout(url, o, ms) {
      let c = null, tm = null;
      const oo = { ...(o || {}) };
      const limit = ms || oo.timeoutMs || timeoutMs;
      delete oo.timeoutMs;
      if (typeof AbortController !== "undefined" && !oo.signal) { c = new AbortController(); oo.signal = c.signal; tm = setTimeout(() => { try { c.abort(); } catch {} }, limit); }
      try { return await fetchImpl(url, oo); } finally { if (tm) clearTimeout(tm); }
    }
    // (probeCache is declared with the pool state above.)
    async function probeDetail(server, force, strict) {
      // health-state touches the server's state store (one cheap read),
      // so a quota-dead primary is NOT "healthy" even though its plain
      // /health stays green. v156: classify WHY — a 503 from
      // health-state means the state store itself is down (free quota
      // exhausted) = "serverLimit"; other 5xx = "server"; no HTTP
      // answer at all = "network". Cached 60s: a probe costs a state
      // read, and probing on every call is part of how the quota died.
      const hit = probeCache[server.id];
      if (!force && hit && now() - hit.at < probeCacheMs) return hit.res;
      let sawServer = false, sawLegacy404 = false;
      for (const base of server.bases) {
        try {
          const r = await fetchWithTimeout(base + "/health-state", { cache: "no-store" }, 8000);
          if (r && r.status === 503) { const res = { ok: false, kind: "serverLimit" }; probeCache[server.id] = { at: now(), res }; return res; }
          if (r && r.status === 404) { sawLegacy404 = true; continue; } // Audit-C: ONLY a legacy 404 may fall back to /health
          if (r && r.status < 500) {
            try { const d = await r.clone().json(); if (d && d.ok === true) { const lvl = (d.selfSafety && d.selfSafety.level) || "ok"; if (lvl === "critical" || lvl === "dead") { const res = { ok: false, kind: "serverLimit", level: lvl }; probeCache[server.id] = { at: now(), res }; return res; } const res = { ok: true, kind: "ok", version: d.version || "", level: lvl }; probeCache[server.id] = { at: now(), res }; return res; } } catch {} // self-safety: critical = full avvakunda mundhe shift
            sawServer = true; continue; // health-state answered not-ok: definitive, /health must not override
          }
          if (r) sawServer = true;
        } catch {}
      }
      // v220: strict (session decisions) never falls back to plain
      // /health — that stays green while the state store is down, and
      // reading it as healthy is how a sick store logged people out.
      if (strict) { const res = { ok: false, kind: sawServer ? "server" : "network" }; probeCache[server.id] = { at: now(), res }; return res; }
      // Older servers without health-state (404) fall back to /health.
      // Audit-C (false health): a 500/401 from health-state used to fall
      // through to a green /health and call a sick server healthy.
      if (!sawLegacy404) { const res = { ok: false, kind: sawServer ? "server" : "network" }; probeCache[server.id] = { at: now(), res }; return res; }
      for (const base of server.bases) {
        try {
          const r = await fetchWithTimeout(base + "/health", { cache: "no-store" }, 8000);
          if (r && r.ok) { const res = { ok: true, kind: "ok" }; probeCache[server.id] = { at: now(), res }; return res; }
          if (r && r.status >= 500) sawServer = true;
        } catch {}
      }
      const res = { ok: false, kind: sawServer ? "server" : "network" };
      probeCache[server.id] = { at: now(), res };
      return res;
    }
    async function probe(server) { return (await probeDetail(server)).ok; }
    async function maybeReviveServers() {
      // Cycle rule: re-probe every limit-dead server (primary first) at
      // most every probeMs; a server rejoins the rotation ONLY when its
      // health-state probe succeeds. When the primary recovers, cycle
      // back to it and keep rotating from there.
      if (!servers.length) return;
      if (now() - lastProbe < probeMs) return;
      lastProbe = now();
      const toProbe = [];
      if (activeIdx !== 0 || limitDead[servers[0].id]) toProbe.push(servers[0]);
      for (const s of servers.slice(1)) if (limitDead[s.id]) toProbe.push(s);
      for (const s of toProbe) {
        const pd = await probeDetail(s, true);
        if (pd.ok) {
          const wasPrimary = s === servers[0];
          markOk(s);
          if (wasPrimary && activeIdx !== 0) setActive(0, "primary healthy — cycle back");
        }
      }
    }
    function buildOrder() {
      const idxs = servers.map((_, i) => i);
      const rotated = idxs.slice(activeIdx).concat(idxs.slice(0, activeIdx));
      const ready = rotated.filter(i => !(fail[servers[i].id] && fail[servers[i].id].until > now()) && !limitDead[servers[i].id]);
      return { rotated, ready };
    }
    /* v220: credentials are per-server. authForServer(id) is resolved
       for the server actually being tried, so the primary token is
       never sent to a backup (its certain 401 used to look like a
       logout), and requiresAuth skips servers holding no session. */
    function optionsFor(o, server) {
      const src = o || {}, out = {};
      for (const k of Object.keys(src)) if (k !== "authForServer" && k !== "requiresAuth" && k !== "authFallback") out[k] = src[k];
      let token = "", fallback = false;
      if (typeof src.authForServer === "function") {
        token = String(src.authForServer(server.id) || "");
        // 2026-12-19 fallback fix (Ajju: automatic ga healthy server ki
        // connect avvali): a backup server is SEEDED at provision with
        // the SAME account + SAME session token as the primary, but the
        // app only stored per-server tokens after a login ON that
        // backup — chicken-and-egg: requiresAuth skipped every backup,
        // so a quota-dead primary meant all-down while healthy backups
        // sat unused (live repro Dec 19: primary chat 500, backup-4
        // never tried). authFallback = the primary session token; it
        // rides to a backup only when that backup has no own token.
        if (!token && server.id !== "primary" && src.authFallback) { token = String(src.authFallback); fallback = !!token; }
        out.headers = { ...(src.headers || {}) };
        if (token) out.headers.authorization = "Bearer " + token; else delete out.headers.authorization;
      }
      return { opts: out, token, fallback };
    }
    function eligible(o, server) { return !(o && o.requiresAuth) || !!optionsFor(o, server).token; }
    async function request(path, o) {
      if (!servers.length) { const e = new Error("net"); e.attempts = []; e.kind = "network"; throw e; }
      await maybeReviveServers();
      const startIdx = activeIdx;
      const attempts = [];
      let { rotated, ready } = buildOrder();
      rotated = rotated.filter(i => eligible(o, servers[i])); ready = ready.filter(i => eligible(o, servers[i]));
      // self-safety early shift: active server critical aithe death
      // varaku wait cheyyakunda healthy fallback ki mundhe shift.
      if (o && o.requiresAuth && ready.length > 1 && now() - lastSelfProbe >= probeMs) {
        lastSelfProbe = now();
        try { const pd = await probeDetail(servers[activeIdx], true); if (!pd.ok && pd.kind === "serverLimit") { markFail(servers[activeIdx], "self-safety " + (pd.level || "critical"), "serverLimit"); onStatus({ type: "shift", from: servers[activeIdx].id, to: "", name: "", why: "ready chesthunna" }); } } catch {}
      }
      if (ready.length > 1) { const bo = buildOrder(); ready = bo.ready.filter(i => eligible(o, servers[i])); }
      if (!rotated.length) { const e = new Error("login"); e.attempts = []; e.kind = "auth"; throw e; }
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
          maybeEmitExhausted(true);
          onStatus({ type: "all-down", attempts, kind: err.kind, hardStop: true });
          throw err;
        }
      }
      for (const i of (ready.length ? ready : rotated)) {
        const server = servers[i];
        const prep = optionsFor(o, server);
        let serverReason = "", serverKind = "network";
        for (const base of server.bases) {
          try {
            const r = await fetchWithTimeout(base + "/" + path, prep.opts);
            // Fallback-token 401 on a backup = that backup was never
            // seeded with this session (or seed aged out). It is NOT a
            // logout and NOT this server being down: record the attempt
            // and continue to the next healthy server.
            if (r.status === 401 && prep.fallback && server.id !== "primary") {
              attempts.push({ server: server.id, base, reason: "http 401 no seeded session", kind: "auth" });
              serverReason = ""; serverKind = "auth";
              continue;
            }
            const is1101 = r.status >= 400 && await bodySays1101(r);
            if (isFailoverStatus(r.status) || is1101) {
              serverReason = "http " + r.status;
              serverKind = (is1101 || r.status === 503) ? "serverLimit" : "server";
              if (r.status >= 500 && serverKind !== "serverLimit") {
                // A 500 on chat does not prove quota death — one cached
                // health-state probe tells quota-dead (503) from generic 500.
                try { const pd = await probeDetail(server); if (pd.kind === "serverLimit") serverKind = "serverLimit"; } catch {}
              }
              attempts.push({ server: server.id, base, reason: serverReason, kind: serverKind });
              // 2026-12-19 quota audit: doors of one server are the SAME
              // Worker/state store — a 5xx/quota answer from door 1 will
              // repeat on door 2 and double the DO burn. Only network
              // failures (ISP/DNS door problems) try the next door.
              break;
            }
            markOk(server);
            setActive(i, attempts.length ? "shifted after failure" : "");
            return { response: r, server, base, shifted: i !== startIdx, attempts, tokenSent: !!prep.token };
          } catch (e) {
            serverReason = "unreachable";
            attempts.push({ server: server.id, base, reason: serverReason, kind: "network" });
          }
        }
        if (serverKind === "auth" && !serverReason) continue; // healthy server, just no seeded session — never cooldown it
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
      maybeEmitExhausted(attempts.length > 0);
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
    // v199 (Ajju 2026-12-07: blind's bell showed empty though the
    // notification exists in primary KV): notifications live ONLY in
    // the primary state store, so they must never ride the pool. A
    // pool shift / hard-stop / cooldown must not swallow them, and a
    // backup server can never answer them (it has no session, no
    // notif keys). requestPrimary tries ONLY the primary server's
    // doors, returns any HTTP answer as-is (the caller decides), and
    // never touches pool state (no fail marks, no active shift, no
    // revive probes). It throws only when no door answers at all.
    async function requestPrimary(path, o) {
      const primary = servers.find(s => s.id === "primary") || servers[0];
      if (!primary) { const e = new Error("net"); e.attempts = []; e.kind = "network"; throw e; }
      const attempts = [];
      const prep = optionsFor(o, primary);
      if (o && o.requiresAuth && !prep.token) { const e = new Error("login"); e.attempts = []; e.kind = "auth"; throw e; }
      for (const base of primary.bases) {
        try {
          const r = await fetchWithTimeout(base + "/" + path, prep.opts);
          return { response: r, server: primary, base, shifted: false, attempts, tokenSent: !!prep.token };
        } catch (e) {
          attempts.push({ server: primary.id, base, reason: "unreachable", kind: "network" });
        }
      }
      const err = new Error("net");
      err.attempts = attempts;
      err.kind = "network";
      throw err;
    }
    function getState() {
      return {
        activeId: servers[activeIdx] ? servers[activeIdx].id : "",
        activeName: servers[activeIdx] ? servers[activeIdx].name : "",
        usingBackup: activeIdx > 0,
        exhausted: allLimitDead(),
        limitDead: Object.keys(limitDead).length,
        servers: servers.map((s, i) => ({ id: s.id, name: s.name, bases: s.bases.slice(), active: i === activeIdx, down: !!(fail[s.id] && fail[s.id].until > now()), reason: (fail[s.id] && fail[s.id].reason) || "", kind: (fail[s.id] && fail[s.id].kind) || "" })),
      };
    }
    return { request, requestPrimary, probe, probeDetail, setServers, getState, _fail: fail };
  }

  root.createJulieApiPool = createJulieApiPool;
  root.normJulieServers = normServers;
  root.shouldEndJulieSession = shouldEndJulieSession;
  if (typeof module !== "undefined" && module.exports) module.exports = { createJulieApiPool, normServers, shouldEndJulieSession };
})(typeof window !== "undefined" ? window : globalThis);

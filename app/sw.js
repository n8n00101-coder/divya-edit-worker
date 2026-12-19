// Julie PWA service worker: app shell offline, API always network. Paths are relative so it works at / and at /divya-edit-worker/app/.
const V = "julie-v237"; // quota audit poll fixes
const ROOT = new URL("./", self.location).href; // scope root
const SHELL = ["./", "app.css", "app.js", "api_pool.js", "voices-kokoro.js", "manifest.webmanifest", "mascot.webp", "mascot-live.webp", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "favicon.png"].map(p => new URL(p, ROOT).href);
/* v220: install fetches the shell fresh (cache:"reload") so a version
   bump can never cache a stale HTTP copy as the new shell. */
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => fetch(u, { cache: "reload" }).then(r => r.ok ? c.put(u, r) : null).catch(() => {})))).then(() => self.skipWaiting())); }); // one missing asset never kills the offline shell
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.href.startsWith(ROOT)) return;
  /* v220: API and the worker file itself are NETWORK ONLY. The old
     catch-all cloned authenticated /api GET answers into the shell
     cache (stale/private, plus work on every read) and could serve
     sw.js from cache, hiding updates. */
  if (u.pathname.includes("/api/") || u.pathname.endsWith("/api") || u.pathname.endsWith("/sw.js")) return;
  const page = e.request.mode === "navigate" || u.href.split(/[?#]/)[0] === ROOT || u.pathname.endsWith("/index.html");
  if (/\.(mp3|mp4|wav|m4a|webm)$/.test(u.pathname)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => new Response("", { status: 504 }))));
    return;
  }
  /* v220 smoothness: stale-while-revalidate. Reopen used to be
     network-first with cache:"reload" for ~1.5 MB of shell before
     first paint, every time, cache or not. Now the cached shell
     paints at once and refreshes in the background; a real release
     still lands through the versioned worker (install fetches fresh,
     controllerchange reloads once, checkUpdate banners). Offline
     and 5xx keep the cached shell; a cache miss goes to network. */
  const key = page ? ROOT : e.request;
  e.respondWith(caches.match(key).then(hit => {
    const net = fetch(new Request(e.request, { cache: "reload" })).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(key, c)); return r; }
      return hit || r;
    }).catch(() => hit || caches.match(ROOT));
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});

// Fix-loop rig Dec16: adversarial YT/IG upload mocks. No network,
// no real account. Bugs pinned: (1) past/garbage publishAt silently
// uploaded immediately (public if privacy=public); (2) resumable
// transfer 500 after Google already completed -> re-PUT to a dead
// session, reported failed though uploaded (duplicate on retry);
// (3) tags over YouTube's 500-char total / containing <> rejected
// the whole upload at session init; (4) IG container EXPIRED read
// as pending forever.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
function seg(s, a, b) { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) { console.log("segment missing", a); process.exit(1); } return s.slice(i, j); }
const helpers = seg(SRC, "// UPLOAD-TEST-DEC15 start", "// UPLOAD-TEST-DEC15 end");
const ytInner = seg(SRC, "async function doPostYoutubeInner", "\nasync function doPostInstagram(");
const igInner = seg(SRC, "async function doPostInstagramInner", "\n  async function ytToken");
let pass = 0, fail = 0; const ck = (n, c, x = "") => { if (c) pass++; else { fail++; console.log("FAIL", n, x); } };
const resp = (j, ok = true, status = 200, headers = {}) => ({ ok, status, json: async () => j, headers: { get: k => headers[String(k).toLowerCase()] || null } });

let calls = [], metas = [], putQueue = [], igStatus = "FINISHED";
const fetchMock = async (url, opts = {}) => {
  const u = String(url); calls.push((opts.method || "GET") + " " + u.split("?")[0]);
  if (u.includes("uploadType=resumable")) { metas.push(JSON.parse(opts.body)); return resp({}, true, 200, { location: "https://upload.example.test/session" }); }
  if (u === "https://upload.example.test/session") return putQueue.length ? putQueue.shift() : resp({ id: "vid123" });
  if (u.endsWith("/media")) return resp({ id: "cont1" });
  if (u.includes("/cont1?")) return resp({ status_code: igStatus });
  if (u.endsWith("/media_publish")) return resp({ id: "media1" });
  return resp({}, false, 404);
};
const ACCTS = { def: "a1", list: [{ id: "a1", email: "a@example.test", yt: true, ytChannelId: "UC_a" }] };
const F = new Function("fetch", "setTimeout", "gAccts", "gResolveAcct", "ytRecheckChannel", "ytToken", "ytPostOpts", "igPostOpts", "postBytes", "EDIT_MAX", "ytErrKind", "histNumForJob", "histMarkPosted", "startYtRunnerUpload", "igResolve", "igContainerSave",
  helpers + "\n" + ytInner + "\n" + igInner + "\nreturn { doPostYoutubeInner, doPostInstagramInner };")(
  fetchMock, fn => fn(),
  async () => ACCTS, async () => "a1", async () => null,
  async () => ({ access_token: "mock" }),
  () => ({ snippet: {}, status: {}, applied: [], unsupported: [], captions: null }),
  () => ({ body: {}, commentsOff: false, applied: [], unsupported: [] }),
  async (e, job) => job === "small" ? new Uint8Array([1, 2, 3]).buffer : null,
  24 * 1024 * 1024, () => "error", async () => null, async () => {},
  async () => ({ ok: true, pending: true }),
  async () => ({ ok: true, ig: "123", token: "mock", account: { id: "123", username: "test" } }),
  async () => {});

// (1) publishAt in the past / garbage: refuse, zero network, never public-now.
for (const [name, publishAt] of [["past", new Date(Date.now() - 3600000).toISOString()], ["garbage", "tomorrow-ish"], ["near-past", new Date(Date.now() + 1000).toISOString()]]) {
  const c0 = calls.length;
  const r = await F.doPostYoutubeInner({ KV: { delete: async () => {} } }, "u", { job: "small", title: "t", privacy: "public", publishAt }, true);
  ck("publishAt " + name + " refused, no upload", !r.ok && r.kind === "bad_publish_at" && calls.length === c0, JSON.stringify(r));
}
// Valid future publishAt still schedules private.
{ const r = await F.doPostYoutubeInner({}, "u", { job: "small", title: "t", privacy: "public", publishAt: new Date(Date.now() + 86400000).toISOString() }, true);
  ck("future publishAt schedules private", r.ok && r.scheduled && metas.at(-1).status.privacyStatus === "private" && !!metas.at(-1).status.publishAt); }

// (2) Transfer 500 but session query says completed (200 + id): ok, no re-PUT.
{ putQueue = [resp({ error: { message: "boom" } }, false, 500), resp({ id: "vidDone" })];
  const c0 = calls.length;
  const r = await F.doPostYoutubeInner({}, "u", { job: "small", title: "t" }, true);
  ck("completed-session 500 recovers as ok", r.ok && r.videoId === "vidDone", JSON.stringify(r));
  ck("no re-PUT after completion", calls.slice(c0).filter(c => c.includes("upload.example.test")).length === 2, calls.slice(c0).join(","));
}
// 308 partial then remainder still resumes.
{ putQueue = [resp({}, false, 500), resp({}, false, 308, { range: "bytes=0-1" }), resp({ id: "vidResumed" })];
  const r = await F.doPostYoutubeInner({}, "u", { job: "small", title: "t" }, true);
  ck("308 partial resume still works", r.ok && r.videoId === "vidResumed", JSON.stringify(r)); }

// (3) Tags clamped to 500 total, <> stripped, array input accepted.
{ const tags = Array.from({ length: 15 }, (_, i) => "<tag" + i + ">" + "x".repeat(90));
  const r = await F.doPostYoutubeInner({}, "u", { job: "small", title: "t", tags }, true);
  const sent = metas.at(-1).snippet.tags;
  ck("tags total <=500, no angle brackets", r.ok && sent.join(",").length <= 500 && !sent.some(t => /[<>]/.test(t)), sent.join(",").length + " " + sent[0]); }

// (4) IG EXPIRED container: honest failure, not pending.
{ igStatus = "EXPIRED";
  const r = await F.doPostInstagramInner({ KV: { delete: async () => {} } }, "u", { job: "j1", caption: "c" }, true);
  ck("IG EXPIRED fails by name", !r.ok && r.kind === "container_expired" && r.published === false, JSON.stringify(r));
  igStatus = "FINISHED";
  const r2 = await F.doPostInstagramInner({ KV: { delete: async () => {} } }, "u", { job: "j1", caption: "c" }, true);
  ck("IG FINISHED still publishes", r2.ok && r2.published === true, JSON.stringify(r2)); }

// Mirror: app_api.js carries the same three fixes.
for (const s of ['kind: "bad_publish_at"', 'kind: "container_expired"'])
  ck("app_api mirror: " + s, API.includes(s) && SRC.includes(s));
// app_api uploads multipart (no resumable session) — resume fix is divya-only.
ck("divya resume-completion fix present", SRC.includes("q.status === 200 || q.status === 201"));

console.log(`ytigfixlooptest: ${pass} passed, ${fail} failed (mocked, no network)`);
process.exit(fail ? 1 : 0);

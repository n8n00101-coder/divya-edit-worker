// DEC15 designated-account YouTube test safety. Real helper + inner
// upload extracted from divya.js; Google is MOCKED — no network, no
// real account/channel, no real upload.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
function seg(s, a, b) { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) { console.log("uploadtesttest: segment missing", a); process.exit(1); } return s.slice(i, j); }
const helpers = seg(SRC, "// UPLOAD-TEST-DEC15 start", "// UPLOAD-TEST-DEC15 end");
const inner = seg(SRC, "async function doPostYoutubeInner", "\nasync function doPostInstagram(");
let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };

const ACCTS = { def: "other", list: [
  { id: "other", email: "other@example.test", yt: true, ytChannelId: "UC_other" },
  { id: "test", email: "test@example.test", yt: true, ytChannelId: "UC_test" },
] };
let calls = [], metas = [], readQueue = [], tokenCalls = 0, runnerCalls = 0, histCalls = 0, captions = null, captionCalls = 0;
const resp = (j, ok = true, status = 200, headers = {}) => ({ ok, status, json: async () => j, headers: { get: k => headers[String(k).toLowerCase()] || null } });
const fetchMock = async (url, opts = {}) => {
  const u = String(url); calls.push((opts.method || "GET") + " " + u.split("?")[0]);
  if (u.includes("uploadType=resumable")) { metas.push(JSON.parse(opts.body)); return resp({}, true, 200, { location: "https://upload.example.test/session" }); }
  if (u === "https://upload.example.test/session") return resp({ id: "vid123" });
  if (u.includes("/youtube/v3/videos?")) return resp({ items: readQueue.length ? readQueue.shift() : [] });
  if (u.includes("/captions?")) { captionCalls++; return resp({ id: "cap1" }); }
  return resp({}, false, 404);
};
const F = new Function("fetch", "setTimeout", "gAccts", "gResolveAcct", "ytRecheckChannel", "ytToken", "ytPostOpts", "postBytes", "EDIT_MAX", "ytErrKind", "histNumForJob", "histMarkPosted", "startYtRunnerUpload",
  helpers + "\n" + inner + "\nreturn { doPostYoutubeInner, ytTestGuard, igTestGuard };")(
  fetchMock, fn => fn(),
  async () => ACCTS,
  async (e, n, hint) => (ACCTS.list.find(a => a.id === hint || a.email === hint) || {}).id,
  async () => null,
  async (e, n, id) => { tokenCalls++; return { access_token: "FAKE_" + (id || "default") }; },
  () => ({ snippet: {}, status: { selfDeclaredMadeForKids: false }, applied: [], unsupported: [], captions }),
  async (e, job) => job === "small" ? new Uint8Array([1, 2, 3]).buffer : null,
  24 * 1024 * 1024, () => "error", async () => null,
  async () => { histCalls++; }, async () => { runnerCalls++; return { ok: true, pending: true }; });
const item = (channelId = "UC_test", privacyStatus = "private", extra = {}) => [{ id: "vid123", snippet: { channelId }, status: { privacyStatus, ...extra } }];
const test = { testUpload: true, account: "test", expectedChannelId: "UC_test", job: "small", title: "t" };

// Refusals happen before any Google call.
{ const c0 = calls.length;
  ck("test needs account+channel", (await F.doPostYoutubeInner({}, "u", { testUpload: true, job: "small" }, true)).kind === "test_account_required");
  ck("test wrong channel refused", (await F.doPostYoutubeInner({}, "u", { ...test, expectedChannelId: "UC_other" }, true)).kind === "wrong_test_channel");
  const t0 = tokenCalls;
  ck("explicit unknown never defaults", (await F.doPostYoutubeInner({}, "u", { account: "nobody", job: "small" }, true)).kind === "wrong_account" && tokenCalls === t0);
  ck("refusals made no network calls", calls.length === c0); }

// Public + scheduled inputs cannot leak into a test; missing first
// read-back is retried, then same-channel private verifies.
{ readQueue = [[], item()]; const h0 = histCalls;
  const r = await F.doPostYoutubeInner({}, "u", { ...test, privacy: "public", publishAt: new Date(Date.now() + 86400000).toISOString(), num: 7 }, true);
  ck("test forced private, no publishAt", metas.at(-1).status.privacyStatus === "private" && !("publishAt" in metas.at(-1).status));
  ck("read-back verified same channel", r.ok && r.verified && r.privacyStatus === "private" && r.channelId === "UC_test" && histCalls === h0 + 1); }

// Uploaded but unverified is a failed test, never history/pass.
for (const [name, q, reason] of [["unlisted", [item("UC_test", "unlisted")], "not_private"], ["wrong channel", [item("UC_other")], "wrong_channel"], ["scheduled", [item("UC_test", "private", { publishAt: "2030-01-01T00:00:00Z" })], "scheduled"], ["missing", [[], [], []], "not_found"]]) {
  readQueue = q; const h0 = histCalls;
  const r = await F.doPostYoutubeInner({}, "u", { ...test, num: 7 }, true);
  ck("read-back " + name + " fails honestly", !r.ok && r.kind === "readback_failed" && r.uploaded && r.verified === false && r.readBack.reason === reason && histCalls === h0);
}

// Big/runner sources cannot be tests (no same-call read-back there).
{ const r0 = runnerCalls; const r = await F.doPostYoutubeInner({}, "u", { ...test, job: "", mediaId: "m1" }, true);
  ck("test runner leg refused", r.kind === "test_source_unavailable" && runnerCalls === r0); }

// Normal product behaviour unchanged: omitted privacy stays unlisted,
// no read-back; captions leg no longer references an undefined encoder.
{ captions = { lang: "en", text: "hello", name: "" }; const c0 = calls.length;
  const r = await F.doPostYoutubeInner({}, "u", { account: "test", job: "small", title: "normal" }, true); captions = null;
  ck("normal default unchanged + captions", r.ok && metas.at(-1).status.privacyStatus === "unlisted" && r.captionsSet && captionCalls === 1 && !calls.slice(c0).some(c => c.startsWith("GET https://www.googleapis.com/youtube"))); }

// Mirror + Instagram static safety (behavioural IG proof: igconnecttest).
ck("app_api helper identical", seg(API, "// UPLOAD-TEST-DEC15 start", "// UPLOAD-TEST-DEC15 end") === helpers);
for (const [name, s] of [["divya", SRC], ["app_api", API]]) {
  ck(name + " test private+readback", s.includes('tg.test ? "private"') && s.includes("ytReadBackPrivate(t, j.id, tg.expectedChannelId)") && s.includes("!tg.test && publishAt"));
  ck(name + " IG test container-only", s.includes("o.containerOnly === true || o.testUpload === true") && s.includes("igTestGuard(o, en)"));
  ck(name + " explicit unknown refused", s.includes('kind: "wrong_account"'));
  ck(name + " own accounts expose channel id for designation", (s.match(/ytChannelId: a\.ytChannelId \|\| ""/g) || []).length === 3);
  ck(name + " test confirm wording honest", s.includes("PRIVATE YouTube test upload") && s.includes("body.containerOnly === true || body.testUpload === true"));
}
console.log(`uploadtesttest: ${pass} passed, ${fail} failed (Google mocked, no network)`);
process.exit(fail ? 1 : 0);

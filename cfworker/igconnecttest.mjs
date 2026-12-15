// DEC13 Instagram picker / guided missing-link / container safety.
// Real functions extracted from divya.js; Graph is MOCKED — no network,
// no real account, no real post. Publish calls are counted, so the
// container-only and status-check legs prove they never publish.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
const UI = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
function seg(s, a, b) { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) { console.log("igconnecttest: segment missing", a); process.exit(1); } return s.slice(i, j); }
const helpers = seg(SRC, "// IG-CONNECT-DEC13 start", "// IG-CONNECT-DEC13 end");
const inner = seg(SRC, "async function doPostInstagramInner", "  async function ytToken");
const uploadHelpers = seg(SRC, "// UPLOAD-TEST-DEC15 start", "// UPLOAD-TEST-DEC15 end");

let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const calls = [];
let pages = [], graphWall = false, statusCode = "FINISHED", nextContainer = 900;
const fetchMock = async (url, opts = {}) => {
  const u = String(url); calls.push((opts.method || "GET") + " " + u.split("?")[0]);
  const j = o => ({ json: async () => o });
  if (u.includes("/me/accounts")) return j(graphWall ? { error: { code: 190, message: "mock wall" } } : { data: pages });
  if (u.endsWith("/media_publish")) return j({ id: "777" });
  if (u.endsWith("/media")) return j({ id: String(++nextContainer) });
  if (u.includes("fields=status_code")) return j({ status_code: statusCode });
  return j({});
};
const F = new Function("fetch", "setTimeout", "igPostOpts", "histNumForJob", "histMarkPosted",
  uploadHelpers + "\n" + helpers + "\n" + inner + "\nreturn { igLinkGuide, igAccountsFromPages, igPickAccount, igConnection, igConnectionPublic, igResolve, igContainerStatus, igPublishContainer, doPostInstagramInner };")(
  fetchMock, (fn) => fn(), () => ({ body: {}, applied: [], unsupported: [], commentsOff: false }), async () => null, async () => {});
const env = () => { const m = new Map(); return { KV: { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k) }, _m: m }; };
const grant = (e, extra = {}) => e._m.set("tok:u1:instagram", JSON.stringify({ access_token: "FAKE_TEST_GRANT", who: "x", ...extra }));
const pubs = () => calls.filter(c => c.includes("media_publish")).length;
const medias = () => calls.filter(c => c.endsWith("/media"));
const TWO = [
  { id: "11", name: "Page One", instagram_business_account: { id: "111", username: "first.acct" } },
  { id: "22", name: "Page Two", instagram_business_account: { id: "222", username: "second.acct" } },
  { id: "33", name: "Dup", instagram_business_account: { id: "222", username: "second.acct" } },
  { id: "44", name: "No IG" },
];

// pure picker rules
{ const a = F.igAccountsFromPages(TWO);
  ck("dedup + skip unlinked pages", a.length === 2 && a[1].pageName === "Page Two");
  ck("several, no pick -> needs_picker", F.igPickAccount(a, "", "").kind === "needs_picker");
  ck("explicit @username exact", F.igPickAccount(a, "@Second.Acct", "").account.id === "222");
  ck("explicit wrong never falls back", F.igPickAccount(a, "999", "111").kind === "wrong_account");
  ck("saved pick wins", F.igPickAccount(a, "", "222").account.id === "222");
  ck("stale saved pick + several -> picker", F.igPickAccount(a, "", "999").kind === "needs_picker");
  ck("single account auto", F.igPickAccount([a[0]], "", "").account.id === "111");
  ck("guide has professional+page+recheck", F.igLinkGuide(true).length === 4 && /Professional/.test(F.igLinkGuide(true)[0]) && /Recheck/.test(F.igLinkGuide(true)[3]) && F.igLinkGuide(false).length === 4); }

// several accounts, no pick: upload refuses, zero media/publish calls
{ const e = env(); grant(e); pages = TWO; graphWall = false; const m0 = medias().length, p0 = pubs();
  const r = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4", caption: "c" }, true);
  ck("needs_picker refusal names accounts", !r.ok && r.kind === "needs_picker" && /first\.acct/.test(r.error) && /nothing was posted/.test(r.error));
  ck("no media/publish on picker refusal", medias().length === m0 && pubs() === p0);
  const pub = F.igConnectionPublic(await F.igConnection(e, "u1"), true);
  ck("public picker shape, no grant", pub.needsPicker === true && pub.accounts.length === 2 && !JSON.stringify(pub).includes("FAKE_TEST_GRANT")); }

// wrong explicit account: nothing posted anywhere
{ const e = env(); grant(e, { igPick: "111" }); pages = TWO; const m0 = medias().length;
  const r = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4", account: "@nobody" }, true);
  ck("wrong_account, no fallback media", !r.ok && r.kind === "wrong_account" && medias().length === m0); }

// container-only on the SECOND account: stops, status check cannot
// publish, publish endpoint helper refuses the test container forever
{ const e = env(); grant(e); pages = TWO; statusCode = "FINISHED"; const p0 = pubs();
  const r = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4", account: "@second.acct", containerOnly: true }, true);
  ck("container-only on picked account", r.ok && r.containerOnly && r.published === false && r.account.id === "222" && medias().at(-1).includes("/222/media"));
  ck("container-only made no publish call", pubs() === p0);
  const st = await F.igContainerStatus(e, "u1", r.container, true);
  ck("status FINISHED is check-only", st.ok && st.status === "FINISHED" && st.published === false && st.containerOnly === true && pubs() === p0);
  const pr = await F.igPublishContainer(e, "u1", r.container, true);
  ck("test container publish refused", !pr.ok && pr.kind === "container_only" && pubs() === p0);
  const un = await F.igPublishContainer(e, "u1", "424242", true);
  ck("unknown container refused", !un.ok && un.kind === "unknown_container" && pubs() === p0); }

// DEC15: a testUpload needs the designated account and can never
// publish, even when the caller forgets containerOnly
{ const e = env(); grant(e, { igPick: "111" }); pages = TWO; statusCode = "FINISHED"; const m0 = medias().length, p0 = pubs();
  const no = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4", testUpload: true }, true);
  ck("IG test needs designated account", !no.ok && no.kind === "test_account_required" && medias().length === m0);
  const r = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4", account: "@second.acct", testUpload: true }, true);
  ck("IG test forced container-only", r.ok && r.testUpload && r.containerOnly && r.published === false && r.account.id === "222" && pubs() === p0);
  const pr = await F.igPublishContainer(e, "u1", r.container, true);
  ck("IG test container publish refused", !pr.ok && pr.kind === "container_only" && pubs() === p0); }

// missing link -> guided steps; recheck with same grant clears it
{ const e = env(); grant(e); pages = [{ id: "11", name: "Page only" }];
  const r = await F.igResolve(e, "u1", "", true);
  ck("nolink + 4 guide steps + no login first", !r.ok && r.kind === "nolink" && r.guide.length === 4 && /no new login/.test(r.error));
  ck("noChannel recorded", JSON.parse(e._m.get("tok:u1:instagram")).noChannel === true);
  pages = [TWO[0]];
  const c = await F.igConnection(e, "u1");
  ck("recheck finds link, clears flag", c.kind === "ok" && !JSON.parse(e._m.get("tok:u1:instagram")).noChannel); }

// Graph wall is not a missing link
{ const e = env(); grant(e); graphWall = true;
  const r = await F.igResolve(e, "u1", "", true); graphWall = false;
  ck("apiwall distinct, no relink guide", !r.ok && r.kind === "apiwall" && !r.guide && /does not mean/.test(r.error)); }

// not connected
{ const r = await F.igResolve(env(), "u1", "", true); ck("notconnected", r.kind === "notconnected"); }

// saved pick posts to that account; pending then confirmed publish
{ const e = env(); grant(e, { igPick: "222" }); pages = TWO; statusCode = "IN_PROGRESS"; const p0 = pubs();
  const r = await F.doPostInstagramInner(e, "u1", { video_url: "https://x.example/v.mp4" }, true);
  ck("pending on saved pick, unpublished", r.ok && r.pending && r.published === false && r.account.id === "222" && pubs() === p0);
  const early = await F.igPublishContainer(e, "u1", r.container, true);
  ck("publish while processing stays pending", early.pending === true && pubs() === p0);
  statusCode = "FINISHED";
  const done = await F.igPublishContainer(e, "u1", r.container, true);
  ck("confirmed publish to recorded account", done.ok && done.published && done.account.id === "222" && pubs() === p0 + 1 && calls.filter(c => c.includes("media_publish")).at(-1).includes("/222/"));
  ck("record dropped after publish", !e._m.has(`igcontainer:u1:${r.container}`)); }

// static: mirror, endpoints, UI, DM pick, chat pending truth
ck("app_api helpers identical", seg(API, "// IG-CONNECT-DEC13 start", "// IG-CONNECT-DEC13 end") === helpers);
for (const [name, s] of [["divya", SRC], ["app_api", API]]) {
  ck(name + " status GET has no publish", !seg(s, 'p === "post/instagram/status"', 'p === "post/instagram/publish"').includes("media_publish"));
  ck(name + " publish is confirmed POST + broker", /post\/instagram\/publish" && req\.method === "POST"/.test(s) && seg(s, 'p === "post/instagram/publish"', 'return appJson(req, { ok: false, error: "not found" }').includes("permCheck"));
  ck(name + " picker endpoints", s.includes('p === "connect/instagram"') && s.includes('p === "connect/instagram/select"'));
  ck(name + " first-account upload gone", !s.includes("async function igAccount("));
  ck(name + " DM uses pick", s.includes("t.igPick ? linked.find"));
  ck(name + " chat pending before ok", s.includes("r.pending ? `Instagram: processing"));
  ck(name + " delete drops containers", s.includes("listDel(`igcontainer:${n}:`)"));
}
ck("UI picker + guide + recheck", UI.includes("data-ig-pick") && UI.includes("ig-guide") && UI.includes("data-ig-recheck") && UI.includes('api("connect/instagram")'));
ck("OAuth stores picker list", SRC.includes("tok.igAccounts = igAccountsFromPages(pg.data)"));

console.log(`igconnecttest: ${pass} passed, ${fail} failed (Graph mocked, no network)`);
process.exit(fail ? 1 : 0);

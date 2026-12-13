// Video-guide LIVE example, run by hand only (2026-12-13).
// Sends one public video id to YouTube's official oEmbed route through
// the real Worker chat path, with a fake local user, no tokens and no
// credentials. Every other network call is fenced off and recorded, so
// this can never scrape a watch page, download a video or run code.
// Without a YouTube API key / connected read token the honest expected
// end state is pending-source: title and channel read, description and
// repository still pending.
// Run: node cfworker/videoguidelivetest.mjs [youtube-url]
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const URL_IN = process.argv[2] || "https://www.youtube.com/watch?v=tanxhNXrJdw";
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const realFetch = globalThis.fetch;
let live = [], fenced = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith("https://www.youtube.com/oembed?")) { live.push(u); return realFetch(url, opts); }
  fenced.push(u.split("?")[0]);
  return new Response("fenced", { status: 404 });
};
const num = "919820001001", uid = "uvglive", tok = ("0001abcdef").padEnd(48, "0");
store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: "vglive@example.com", phone: num, pwv: 1, created: 1 }));
store.set(`sess:${tok}`, `a:${uid}:1`);
store.set(`ph:${num}`, uid);
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_REPO: "owner/repo", OWNERS: "", FRIENDS: "" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
const r = await worker.fetch(new Request("https://divya.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, body: JSON.stringify({ text: `${URL_IN} setup this`, lang: "en" }) }), env, { waitUntil() {}, passThroughOnException() {} });
const json = await r.json().catch(() => null);
const id = store.get(`chatpending:${num}:video-link-setup`);
const rec = id ? JSON.parse(store.get(`chatjob:${id}`)) : null;
console.log(JSON.stringify({
  httpStatus: r.status, intent: json && json.intent, state: rec && rec.state,
  sources: rec && rec.sources, video: rec && rec.video, blockers: rec && rec.blockers,
  transcript: rec && rec.transcript && rec.transcript.status, frames: rec && rec.frames && rec.frames.status,
  executed: rec && rec.executed, installed: rec && rec.installed, setupDone: rec && rec.setupDone,
  reply: json && json.reply, liveCalls: live.length, fencedCalls: fenced,
}, null, 2));
const ok = !!(rec && rec.fetched && rec.video && rec.video.title && rec.executed === false && live.length === 1);
console.log(ok ? "LIVE OK: official oEmbed metadata read through the real chat path; nothing downloaded or run" : "LIVE NOT PROVEN: see state/blockers above");
process.exit(ok ? 0 : 1);

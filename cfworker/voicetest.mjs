// v172 voice battery (Ajju 2026-12-05): lecturer speaking settings
// from the Divi sample + gender-correct voice selection everywhere
// + clean-voice (no robotic noise) gate wiring.
// Run: node voicetest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

let pass = 0, fail = 0;
const T = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };

const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const kokoro = readFileSync(new URL("../app/voices-kokoro.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const runner = readFileSync(new URL("../runner.py", import.meta.url), "utf8");
const voiceJob = readFileSync(new URL("../voice_job.py", import.meta.url), "utf8");
const voiceGate = readFileSync(new URL("../voicegate.py", import.meta.url), "utf8");
const specEngine = readFileSync(new URL("../spec_engine.py", import.meta.url), "utf8");

// --- catalog integrity: id prefix, gender field and Kokoro id agree
const voicesSrc = app.match(/const VOICES = \[([\s\S]*?)\n\];/)[1];
const VOICES = eval("[" + voicesSrc + "]");
T("catalog has 21 voices (house + 20)", VOICES.length === 21, String(VOICES.length));
T("every m- voice is gender M with male Kokoro id", VOICES.filter(v => v.id.startsWith("m-")).every(v => v.gender === "M" && /^(am_|bm_)/.test(v.kokoro) && /^hm_/.test(v.kokoroHi)));
T("every f- voice is gender F with female Kokoro id", VOICES.filter(v => v.id.startsWith("f-")).every(v => v.gender === "F" && /^(af_|bf_)/.test(v.kokoro) && /^hf_/.test(v.kokoroHi)));
T("house Julie is female", VOICES.find(v => v.id === "house-julie").gender === "F");
T("kokoro picker uses catalog gender", kokoro.includes('voice.gender === "M" ? "M" : "F"') && kokoro.includes("KOKORO_HI[gender]"));

// --- system voice picker: boy name -> male, girl name -> female
const pickerSrc = app.match(/const SYS_FEMALE_NAMES[\s\S]*?function lecturerPick[\s\S]*?\n\}/)[0];
const S = { lang: "te", voiceId: "house-julie" };
const api = new Function("VOICES", "S", pickerSrc + "; return { systemVoiceGender, pickSystemVoice, LECTURE_VOICE_SETTINGS, lecturerPick };")(VOICES, S);
const arjun = VOICES.find(v => v.name === "Arjun");
const priya = VOICES.find(v => v.name === "Priya");
const googleOnly = [{ name: "Google US English", lang: "en-US" }, { name: "Google UK English Male", lang: "en-GB" }, { name: "Google UK English Female", lang: "en-GB" }];
T("Google alone is not female", api.systemVoiceGender("Google हिन्दी") === "" && api.systemVoiceGender("Google Telugu") === "");
T("boy pick gets male Google voice", api.pickSystemVoice(googleOnly, arjun, ["en-GB", "en-US"]).name === "Google UK English Male");
T("girl pick gets female Google voice", api.pickSystemVoice(googleOnly, priya, ["en-GB", "en-US"]).name === "Google UK English Female");
const mixed = [{ name: "Microsoft Zira", lang: "en-US" }, { name: "Microsoft David", lang: "en-US" }];
T("boy pick never lands on known female", api.pickSystemVoice(mixed, arjun, ["en-US"]).name === "Microsoft David");
T("girl pick never lands on known male", api.pickSystemVoice(mixed, priya, ["en-US"]).name === "Microsoft Zira");
const unknownOnly = [{ name: "Google Telugu", lang: "te-IN" }];
T("unknown-gender voice still usable", api.pickSystemVoice(unknownOnly, arjun, ["te-IN"]).name === "Google Telugu");
const femaleOnly = [{ name: "Microsoft Zira", lang: "en-US" }];
T("only opposite known voice -> no wrong-gender pick", api.pickSystemVoice(femaleOnly, arjun, ["en-US"]) === null);
T("lecture settings from sample", api.LECTURE_VOICE_SETTINGS.phrasePauseMs === 340 && api.LECTURE_VOICE_SETTINGS.sentencePauseMs === 520 && api.LECTURE_VOICE_SETTINGS.stepPauseMs === 650);
T("lecturer pick clamps pitch (no robotic extremes)", api.lecturerPick(VOICES.find(v => v.name === "Chintu")).pitch <= 1.15 && api.lecturerPick(arjun).gender === "M");

// --- narration plan: pauses, emphasis, no pause inside numbers
const planSrc = app.match(/function boardNarrationPhrases[\s\S]*?function boardNarrationText[\s\S]*?\n\}/)[0];
const planApi = new Function("S", "LECTURE_VOICE_SETTINGS", planSrc + "; return { boardNarrationPlan, boardNarrationText };")(S, api.LECTURE_VOICE_SETTINGS);
const plan = planApi.boardNarrationPlan({ head: "Sunlight", line: "aaku 3,500 chinna parts tho velugu theesukuntundhi, mariyu aaharam thayaru chesthundhi" }, 1, 5);
T("plan starts with lecturer connector", plan[0].text === "Ippudu ikkada chudu" && plan[0].pauseAfterMs === 340, JSON.stringify(plan));
T("head is its own emphasized phrase with sentence pause", plan[1].text === "Sunlight" && plan[1].emphasis === true && plan[1].pauseAfterMs === 520, JSON.stringify(plan));
T("number never split (no pause inside 3,500)", plan.some(p => p.text.includes("3,500")) && !plan.some(p => /(^|\s)500(\s|$)/.test(p.text) && !p.text.includes("3,500")), JSON.stringify(plan));
T("number phrase emphasized", plan.find(p => p.text.includes("3,500")).emphasis === true);
T("last phrase carries step pause", plan[plan.length - 1].pauseAfterMs === 650);
const txt = planApi.boardNarrationText({ head: "Water", line: "verlu neeru theesukuntayi" }, 0, 3);
T("Divi text shaped with sentences", /^Chudu, Water\. verlu neeru theesukuntayi\.$/.test(txt), txt);

// --- wiring: chat + board share the picker; fallback keeps gender
T("chat fallback uses shared picker", app.includes("const v = pickSystemVoice(list, pick, want);"));
T("board fallback uses shared picker", app.includes("pickSystemVoice(list, pick, want); // v172"));
T("old google=female regex gone", !app.includes("samantha|google"));
T("board speaks phrase by phrase", app.includes("boardNarrationPlan(step, index, total)") && app.includes("p.pauseAfterMs"));
T("Divi fallback keeps selected gender", app.includes("lecturerPick(voiceById(S.voiceId))"));
T("lecture render sends voiceId", app.includes("voiceId: S.voiceId"));

// --- worker: settings stored, Tamil never charged, brief gender
T("worker stores lecture settings", worker.includes('style: "lecture", settings') && worker.includes("cleanVoiceGate: true"));
T("worker Tamil check before spend", worker.indexOf("divi_lang_unsupported") < worker.indexOf("const tk = await tokSpend(env, u.n, TOK.COST.voice)"));
T("house-julie brief gender female", worker.includes('=== "house-julie" ? "female"'));
T("explicit user gender wins over selected voice", worker.includes("voice-over gender:/i.test(brief)"));
T("catalog names parse to gender", worker.includes("arjun|rahul|vikram|kabir") && worker.includes("chinni|bunny|anu|meera"));
T("lecture render stores voiceGender", worker.includes("voiceGender, cards, details") || worker.includes("bgm, voiceGender, cards"));

// --- runner + spec engine + clean gate
T("spec engine parses voice-over gender", specEngine.includes("voice[-\\s]*over\\s+gender"));
T("spec engine catalog names route by gender", specEngine.includes("pedda nanna") && specEngine.includes('"boy": "male"'));
T("runner lecture gender voices", runner.includes("te-IN-MohanNeural") && runner.includes("ta-IN-ValluvarNeural") && runner.includes('vgender != "male"'));
T("runner lecturer narration", runner.includes("def _lec_narration") && runner.includes("Ippudu ikkada chudu"));
T("clean gate checks clipping + pause noise + hum", voiceGate.includes("clipping") && voiceGate.includes("pause_noise") && voiceGate.includes("hum_tone"));
T("voice job gates before shipping", voiceJob.includes("clean_voice_gate") && voiceJob.includes('fail("clean_voice_gate")'));
T("runner gates lecture audio", runner.includes("lecture clean voice gate step") && runner.includes("lecture fallback clean voice gate step"));

// --- worker runtime: Tamil 501 with no charge, lecture settings stored
writeFileSync("/tmp/_divya_voice.mjs", worker);
const wmod = (await import(pathToFileURL("/tmp/_divya_voice.mjs").href)).default;
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer; return v; }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
globalThis.fetch = async url => {
  const u = String(url);
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
const USER = "919999999999";
async function call(path, body) {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", GH_TOKEN: "gh-test", GH_REPO: "test/repo", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", AI: { async run() { return {}; } } };
  await kv.put("sess:" + "a".repeat(48), USER);
  const req = new Request("https://worker.test/api/" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: JSON.stringify(body) });
  const res = await wmod.fetch(req, env, { waitUntil() {} });
  return { status: res.status, json: await res.json().catch(() => ({})), kv };
}
{
  const r = await call("voice/speak", { text: "வணக்கம் இது ஒரு சோதனை", voice: "house" });
  T("Tamil Divi honest 501", r.status === 501 && r.json.error === "divi_lang_unsupported", JSON.stringify(r.json));
  T("Tamil creates no voice job (no charge path)", ![...r.kv.m.keys()].some(k => k.startsWith("vjob:")));
}
{
  const r = await call("voice/speak", { text: "Chudu, Sunlight. aaku velugu theesukuntundhi", voice: "house", style: "lecture", settings: api.LECTURE_VOICE_SETTINGS });
  T("lecture voice job queued", r.json.ok === true && !!r.json.job, JSON.stringify(r.json));
  const rec = JSON.parse(await r.kv.get("vjob:" + r.json.job) || "{}");
  T("lecture settings stored on job", rec.style === "lecture" && rec.settings && rec.settings.phrasePauseMs === 340 && rec.settings.cleanVoiceGate === true, JSON.stringify(rec));
  T("lecture text sentence-shaped", /\.$/.test(rec.text || ""), rec.text);
}

console.log(`\nvoicetest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

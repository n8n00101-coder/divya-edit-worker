// v134 VISUAL PIPELINE + SECURE CARD battery (Ajju 2026-12-04):
// drives the REAL Worker handlers with a stubbed brain. Proves:
// education/process/compare questions return a structured visual
// payload (child-simple cards) in app chat and numbered simple text
// on WhatsApp; normal chat and video orders are never hijacked;
// a key pasted in chat is NOT saved and never stored in history;
// payment keys seal via the secure-card endpoint and flip the plan
// to configured without the secret ever appearing in storage plain.
// Run: node visualtest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_visual.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_visual.mjs").href)).default;

const USER = "919999999999";
const CHAT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer; return v; }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
let outbox = [];
const BRAIN = async msgs => {
  const sys = (msgs.find(m => m.role === "system") || {}).content || "";
  const usr = (msgs.filter(m => m.role === "user").pop() || {}).content || "";
  if (/small child/.test(sys)) {
    if (/styels/i.test(usr)) return "TITLE: Mokka Perugudala\nSTYLE: flow\nFLOW: Vithanam -> Molaka -> Puvvu -> Phalam\n1. Seed: vithanam nela meda padukunna\n2. Sprout: molaka paiki vachadu\n3. Flower: puvvu vaccadu\n4. Fruit: phalam padadu, naku tina\n5. Plant: mokka perigincham\nDETAIL: Water: verlu neellu taggarulu tisukunnaaru";
    if (/parts/i.test(usr)) return "TITLE: Plant Parts\nSTYLE: parts\n1. Leaf: aaku aaharam thayaru chesthundhi\n2. Stem: kandam mokka ni nilabeduthundhi\n3. Root: verlu neeru theesukuntayi\n4. Flower: puvvu vithanam isthundhi\n5. Seed: vithanam kotha mokka avthundhi\nDETAIL: Sunlight: aaku ki velugu chaala avasaram\nDETAIL: Water: verlu neeru paiki pampisthayi";
    if (/compare|difference/i.test(usr)) return "TITLE: Cat vs Dog\nSTYLE: compare\n1. Cat: small pet, meow sound chesthundi\n2. Cat: okkate aadukuntundhi\n3. Cat: clean ga untundhi\n4. Dog: loyal pet, bark chesthundi\n5. Dog: manushulatho aadukuntundhi\n6. Dog: guard ga untundhi\nDETAIL: Cat: raathri baaga chusthundhi\nDETAIL: Dog: smell power ekkuva untundhi";
    if (/bike|motorcycle|car|motor|engine/i.test(usr)) {
      if (/STRICT/.test(sys)) return "TITLE: Bike Ela Run Avthundhi\nSTYLE: flow\nFLOW: Petrol -> Engine -> Piston -> Chain -> Wheel\n1. Petrol: bike petrol tank nundi engine ki velthundhi\n2. Engine: engine lo petrol fire avthundhi\n3. Piston: piston paiki kindhaki kaduluthundhi\n4. Crank: crank shaft tiruguthundhi\n5. Chain: chain venaka wheel ni tiruguthundhi\n6. Wheel: wheel tirigithe bike munduku velthundhi\nDETAIL: Spark: spark plug petrol ni fire chesthundhi\nDETAIL: Gear: gear speed ni marchuthundhi";
      return "TITLE: Bike\nSTYLE: steps\n1. Kind: kind teacher small child\n2. Source: source lines per idea\n3. Steps: steps compare timeline flow parts\n4. Romanized: romanized script telugu latin";
    }
    return "TITLE: Photosynthesis\nSTYLE: flow\nFLOW: Sunlight -> Leaf -> Food -> Oxygen\n1. Sunlight: aaku surya velugu theesukuntundhi\n2. Water: verlu neeru theesukuntayi\n3. Air: aaku gaali theesukuntundhi\n4. Food: aaku aaharam thayaru chesthundhi\n5. Oxygen: mokka gaali vaduluthundhi\n6. Plant: mokka pedhadhi ga peruguthundhi\nDETAIL: Leaf: aaku lo chinna kitchen laaga pani jaruguthundhi\nDETAIL: Root: verlu neeru aaku varaku pampisthayi";
  }
  return "Sare, artham ayindhi.";
};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) { let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {} if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body }); return Response.json({ messages: [{ id: "wamid.test" }] }); }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: CHAT_MODELS.map(id => ({ id, active: true })) });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) { let msgs = []; try { msgs = JSON.parse(opts.body || "{}").messages || []; } catch {} return Response.json({ choices: [{ message: { content: await BRAIN(msgs) } }] }); }
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  if (u.includes("openrouter.ai") || u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};
let seq = 0;
function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", GH_TOKEN: "gh-test", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", AI: { async run() { return {}; } } };
  outbox = []; return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function appChat(world, text, user = USER) {
  const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await world.kv.put("sess:" + "a".repeat(48), user);
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: JSON.stringify({ text, lang: "te" }) });
  const res = await worker.fetch(req, world.env, ctx); await drain(ctx); return res.json().catch(() => ({}));
}
async function appApi(world, path, body, method = "POST", as = USER) {
  const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await world.kv.put("sess:" + "a".repeat(48), as);
  const req = new Request("https://worker.test/api/" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
  const res = await worker.fetch(req, world.env, ctx); await drain(ctx); return res.json().catch(() => ({}));
}
async function sendWA(world, text) {
  const before = outbox.length; const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from: USER, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  const req = new Request("https://worker.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await worker.fetch(req, world.env, ctx); await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER);
}
let pass = 0, fail = 0;
const T = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };

{ // 1) education visual in app chat
  const w = makeWorld();
  const d = await appChat(w, "photosynthesis explain cheyu simple ga");
  T("visual payload present", !!(d.visual && d.visual.cards && d.visual.cards.length >= 3), JSON.stringify(d).slice(0, 200));
  T("visual style flow + chips", d.visual && d.visual.style === "flow" && (d.visual.flow || []).length >= 3);
  T("cards child-simple (<=11 words)", d.visual && d.visual.cards.every(c => c.line.split(" ").length <= 11));
  T("extended explanation cards", d.visual && d.visual.cards.length >= 5, JSON.stringify(d.visual && d.visual.cards));
  T("supporting details present", d.visual && (d.visual.details || []).length >= 2 && d.visual.details.every(c => c.line.split(" ").length <= 12), JSON.stringify(d.visual && d.visual.details));
  T("reply is card line, not text twin", /Lecture ready/.test(d.reply || "") && !/1\./.test(d.reply || ""), (d.reply||"").slice(0,120));
  T("board payload v3", d.visual && d.visual.v === 3 && d.visual.board === true);
  T("board vis kinds drawn objects", d.visual && d.visual.cards.every(c => typeof c.vis === "string" && c.vis.length > 2) && d.visual.cards.some(c => c.vis === "sun") && d.visual.cards.some(c => c.vis === "air"), JSON.stringify(d.visual && d.visual.cards));
  T("no generic shape fallbacks", d.visual && d.visual.cards.concat(d.visual.details || []).every(c => !["circle", "box", "triangle"].includes(c.vis)), JSON.stringify(d.visual && d.visual.cards.concat(d.visual.details || [])));
}
{ // 1b) v153 screenshot: misspelled style ask -> lecture card, corrected spelling
  const w = makeWorld();
  await appChat(w, "photosynthesis explain cheyu simple ga");
  const d = await appChat(w, "Verey visual styels lo chupinchu ani chepa");
  T("styels ask returns visual card", !!(d.visual && d.visual.cards && d.visual.cards.length >= 3), JSON.stringify(d).slice(0, 200));
  const all = (d.visual ? d.visual.cards.concat(d.visual.details || []).map(c => c.head + " " + c.line).join(" ") : "");
  T("spelling corrected", !/vaccadu|vachadu|padadu|perigincham|\bmeda\b|naku tina|taggarulu|tisukunnaaru/.test(all) && /vachindi|padindi|peruguthundi|meeda/.test(all), all.slice(0, 240));
}
{ // 1c) v153 style brain: same topic, 3 style asks -> 3 different styles
  const w = makeWorld();
  const d1 = await appChat(w, "photosynthesis explain cheyu simple ga");
  const d2 = await appChat(w, "Verey visual styels lo chupinchu ani chepa");
  const d3 = await appChat(w, "Inka verey style lo chupinchu");
  const models = [d1, d2, d3].map(d => d.visual && d.visual.model);
  T("3 style asks -> 3 different styles", models.every(Boolean) && new Set(models).size === 3, JSON.stringify(models));
}
{ // 1d) v153: topic ask -> fitting style; styles ask -> existing styles list
  const w = makeWorld();
  const d = await appChat(w, "mokka ela peruguthundhi explain cheyu");
  T("topic ask fitting style", !!(d.visual && ["gardengrowth", "flow", "cycle"].includes(d.visual.model)), JSON.stringify(d.visual || {}).slice(0, 160));
  const d2 = await appChat(w, "Visual styles em unnay? List cheppu");
  T("styles ask lists existing styles", /comic strip/.test(d2.reply || "") && /mind map/.test(d2.reply || "") && !d2.visual, (d2.reply || "").slice(0, 200));
}
{ // 2) compare style
  const w = makeWorld();
  const d = await appChat(w, "cat ki dog ki difference explain cheyu");
  T("compare style chosen", d.visual && d.visual.style === "compare", JSON.stringify(d.visual || {}).slice(0, 160));
  T("compare board cat/dog visuals", d.visual && d.visual.cards.some(c => c.vis === "cat") && d.visual.cards.some(c => c.vis === "dog"));
}
{ // 3) parity: normal chat not hijacked
  const w = makeWorld();
  const d = await appChat(w, "hi, ela unnav");
  T("normal chat has no visual", !d.visual && typeof d.reply === "string" && d.reply.length > 0);
}
{ // 4) parity: video order not hijacked into visual
  const w = makeWorld();
  const d = await appChat(w, "oka video cheyu trees topic meedha");
  T("video order has no visual", !d.visual, JSON.stringify(d).slice(0, 160));
}
{ // 5) chat key paste: not saved, not in history, secure-card direction
  const w = makeWorld();
  const key = "gsk_" + "A".repeat(30);
  const d = await appChat(w, "naa key " + key + " save cheyu");
  T("key paste -> secure card direction", /secure card/.test(d.reply || ""), (d.reply || "").slice(0, 160));
  const hist = await w.kv.get("h:" + USER);
  T("key not in stored history", !!hist && !hist.includes(key));
  const ukeys = [...w.kv.m.keys()].filter(k => k.startsWith("ukey:"));
  T("key not saved as ukey", ukeys.length === 0, ukeys.join(","));
}
{ // 6) payment keys: admin-only merchant keys (v142)
  const w = makeWorld();
  const denied = await appApi(w, "pay/keys", { provider: "razorpay", id: "rzp_test_12345678", secret: "testsecret12345678901234" });
  T("normal user pay/keys admin_only", denied.ok !== true && denied.error === "admin_only", JSON.stringify(denied).slice(0, 120));
  const r = await appApi(w, "pay/keys", { provider: "razorpay", id: "rzp_test_12345678", secret: "testsecret12345678901234" }, "POST", "917993610173");
  T("pay/keys ok (admin)", r.ok === true, JSON.stringify(r).slice(0, 120));
  const rec = await w.kv.get("paykeys:merchant:razorpay");
  T("paykeys sealed merchant record exists", !!rec && !rec.includes("testsecret12345678901234"));
  const plan = await appApi(w, "plan", null, "GET");
  T("plan pay configured via merchant keys", plan.pay && plan.pay.configured === true, JSON.stringify(plan.pay || {}));
  const bad = await appApi(w, "pay/keys", { provider: "razorpay", id: "x", secret: "y" }, "POST", "917993610173");
  T("pay/keys rejects short keys", bad.ok !== true);
  const admDenied = await appApi(w, "admin/overview", null, "GET");
  T("normal user admin/overview admin_only", admDenied.ok !== true && admDenied.error === "admin_only");
  const adm = await appApi(w, "admin/overview", null, "GET", "917993610173");
  T("admin overview ok", adm.ok === true && adm.payments && adm.payments.razorpay === true, JSON.stringify(adm).slice(0, 160));
}
{ // 7) WhatsApp visual twin
  const w = makeWorld();
  const out = await sendWA(w, "photosynthesis explain cheyu");
  T("WA visual numbered text", out.some(o => /1\./.test(o.text || "") && /Sunlight|aaku/i.test(o.text || "") && /Inka telusuko/.test(o.text || "")), JSON.stringify(out).slice(0, 200));
}
{ // 8) parts board (labelled diagram style)
  const w = makeWorld();
  const d = await appChat(w, "plant parts explain cheyu");
  T("parts style chosen", d.visual && d.visual.style === "parts", JSON.stringify(d.visual || {}).slice(0, 160));
  T("parts board visuals", d.visual && d.visual.board === true && d.visual.cards.some(c => c.vis === "leaf"));
}
{ // 9) Visual Explanation Engine model selection
  const cases = [["mind iceberg psychology explain cheyu", "iceberg"], ["maths balance equation explain cheyu", "balance"], ["pipeline input process output explain cheyu", "pipeline"], ["habit loop explain cheyu", "loop"], ["what how why framework explain cheyu", "framework"], ["maths multiple representations explain cheyu", "mathreps"], ["visual communication elements explain cheyu", "viswheel"], ["brain parts frontal temporal explain cheyu", "brainparts"], ["visual learning brain benefits explain cheyu", "brainlearn"], ["education infographic study skills explain cheyu", "eduinfo"], ["criteria evaluation rubric explain cheyu", "criteria"], ["mapping function words images explain cheyu", "mapping"], ["mind map ideas explain cheyu", "mindmap"], ["icon map symbols explain cheyu", "iconmap"], ["abstract information design explain cheyu", "abstractinfo"], ["data charts visual explain cheyu", "datacharts"], ["visual communication poster explain cheyu", "poster"], ["pencil sketch rough explain cheyu", "pencilsketch"], ["sketchnote summary board explain cheyu", "pencilsketch"], ["timeline history explain cheyu", "timelinepath"], ["water cycle diagram explain cheyu", "cycle"], ["pyramid hierarchy levels explain cheyu", "pyramid"], ["venn overlap common parts explain cheyu", "venn"], ["quadrant four boxes explain cheyu", "quadrant"], ["funnel shortlist explain cheyu", "funnel"], ["ladder level up explain cheyu", "ladder"], ["journey path route map explain cheyu", "journeypath"], ["comic strip panels explain cheyu", "comicstrip"], ["recipe cooking steps explain cheyu", "recipesteps"], ["garden plant growth explain cheyu", "gardengrowth"], ["building blocks foundation explain cheyu", "buildingblocks"], ["gears machine explain cheyu", "gearsmachine"], ["river flow explain cheyu", "riverflow"], ["mountain climb goal explain cheyu", "mountainclimb"], ["rocket launch explain cheyu", "rocketlaunch"], ["detective clues board explain cheyu", "detectiveboard"], ["lab experiment test tube explain cheyu", "labexperiment"], ["city map streets explain cheyu", "citymap"], ["family tree ancestors explain cheyu", "familytree"], ["pros cons weigh choices explain cheyu", "scales"], ["traffic signal red yellow green explain cheyu", "trafficsignals"], ["treasure map explain cheyu", "treasuremap"], ["house rooms explain cheyu", "houserooms"], ["bridge build connect two sides explain cheyu", "bridgebuild"], ["puzzle pieces fit explain cheyu", "puzzlefit"], ["shield safety protect explain cheyu", "shieldguard"], ["weather watch explain cheyu", "weatherwatch"], ["sports team play explain cheyu", "sportsplay"], ["music rhythm beat explain cheyu", "musicrhythm"], ["film scenes movie explain cheyu", "filmscenes"]];
  for (let ci = 0; ci < cases.length; ci++) { const [q, m] = cases[ci]; const w = makeWorld(); const cu = "9199999" + String(10000 + ci); w.env.OWNERS = cu; const d = await appChat(w, q, cu); T("model " + m, d.visual && d.visual.model === m, JSON.stringify(d.visual || {}).slice(0, 140)); }
}
{ // 9b) v188 content gate: instruction-echo fragments never ship; retry yields real bike content
  const w = makeWorld();
  const d = await appChat(w, "Bike ela run avthundhi visual fa chupinchu");
  const all = d.visual ? d.visual.cards.concat(d.visual.details || []).map(c => c.head + " " + c.line).join(" ").toLowerCase() : "";
  T("bike lecture real content", !!(d.visual && d.visual.cards.length >= 4 && /piston/.test(all) && /chain/.test(all)), JSON.stringify(d.visual || {}).slice(0, 200));
  T("bike lecture no echo fragments", !/kind teacher|romanized script|source lines|steps compare/.test(all), all.slice(0, 200));
  /* v189: bike-engine topic selects the mechanical cutaway
     representation, parts named in working order. */
  const parts = d.visual ? d.visual.cards.map(c => c.part) : [];
  T("bike selects mechanical representation", !!(d.visual && d.visual.rep === "mech" && d.visual.model === "mechcutaway"), JSON.stringify(d.visual || {}).slice(0, 200));
  T("bike parts in working order", JSON.stringify(parts) === JSON.stringify(["petrol", "piston", "spark", "crank", "chain", "wheel"]), parts.join(","));
  /* Ajju 2026-12-07 defect 4: a mechanical topic must NEVER get a
     human face or a generic person — its cards are parts only. */
  const vises = d.visual ? d.visual.cards.map(c => c.vis) : [];
  T("mechanical topic never gets a human face", !!(d.visual && vises.length === 6 && !vises.some(v => /person|face|stickman|human/.test(v))), vises.join(","));
  /* Defect 3: a second mechanical topic also routes to the parts
     representation, not the generic board. */
  const w2 = makeWorld();
  const d2 = await appChat(w2, "car engine ela work chesthundhi explain cheyu");
  T("car engine also selects mechanical representation", !!(d2.visual && d2.visual.rep === "mech" && d2.visual.model === "mechcutaway"), JSON.stringify(d2.visual || {}).slice(0, 200));
}
{ // 10) lecture card + lecture room wiring in the app
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/app.css", import.meta.url), "utf8");
  T("lecture card in chat", app.includes("lecture-card") && app.includes("Open lecture") && css.includes(".lecture-card"));
  T("lecture room opens full-screen", app.includes("openLectureRoom") && app.includes("lecture-room") && css.includes(".lecture-room{position:fixed"));
  T("lecture room back + exit", app.includes("lecture-back") && app.includes("lecture-exit") && app.includes("closeLectureRoom"));
  T("highlight sync wired", app.includes("setBoardFocus") && app.includes("m-focusring") && app.includes("data-step"));
  T("voice-over sync wired", app.includes("boardPlayVoice") && app.includes("boardPlayHouse") && app.includes("boardSpeakKokoro") && app.includes("boardSpeakSystem"));
  T("doubt option wired", app.includes("b-doubtbtn") && app.includes("boardDoubt") && app.includes("Doubt:"));
  const sceneCases = [...app.match(/SK_MODEL_FORMAT = \{([^}]*)\}/)[1].matchAll(/([a-z0-9]+):/g)].map(m => m[1]);
  T("visual style catalog count", new Set(sceneCases).size >= 70, String(new Set(sceneCases).size));
  T("new style families drawn", ["framework", "mathreps", "viswheel", "brainparts", "brainlearn", "eduinfo", "criteria", "mapping", "mindmap", "iconmap", "sketchnote", "abstractinfo", "datacharts", "poster", "pencilsketch", "timelinepath", "cycle", "pyramid", "venn", "quadrant", "funnel", "ladder", "journeypath", "comicstrip", "recipesteps", "gardengrowth", "buildingblocks", "gearsmachine", "riverflow", "mountainclimb", "rocketlaunch", "detectiveboard", "labexperiment", "citymap", "familytree", "scales", "trafficsignals", "treasuremap", "houserooms", "bridgebuild", "puzzlefit", "shieldguard", "weatherwatch", "sportsplay", "musicrhythm", "filmscenes"].every(m => sceneCases.includes(m)));
  T("sketchnote formats wired", ["flowchart", "timeline", "pyramid", "venn", "coordinate", "diagram", "drawing", "map", "scene"].every(f => app.includes(`"${f}"`)) && app.includes("skFormatFor"));
  T("black marker sketchnote style", app.includes("sk-title") && css.includes(".sk-title") && app.includes("lk.dash ? 1.1 : 1.3"));
  T("v167 hand-drawn strokes", app.includes("skHandify") && app.includes("skHandEls") && app.includes("skHandCircle") && app.includes("no perfect straight lines") && app.includes("tapered ends"));
  T("v167 per-letter handwriting", app.includes("[...up]") && app.includes("hand-shaped capitals") && app.includes("skJ(sd + ci * 3, .03)"));
  T("human teacher narration wired", app.includes("boardNarrationPlan") && app.includes("Ippudu ikkada chudu") && app.includes("LECTURE_VOICE_SETTINGS") && app.includes("boardNarrationPlan(step, index, total)") && app.includes("m-pointer") && app.includes("requestAnimationFrame(move)"));
  T("plain white full-screen whiteboard", css.includes(".lecture-room{background:#FFFFFF") && css.includes(".lecture-room .board{position:absolute;inset:0") && css.includes(".lecture-room .b-scene{flex:1 1 auto;min-height:0;background:#FFFFFF;border:0") && app.includes('viewBox="0 0 360 640"'));
  T("small progressive steps board", app.includes("skExpandSteps") && app.includes("skGeometryCheck") && app.includes("sk-step") && css.includes(".sk-step.shown") && !app.includes('viewBox="0 0 320 560"'));
  T("v162 mistake gates wired", app.includes("skGateCheck") && app.includes("skCleanSteps") && app.includes("link-dangling") && app.includes("link-order") && app.includes("crowded") && app.includes("step-count"));
  T("v188 board defect gates", app.includes("label-overlap-") && app.includes("arrow-far") && app.includes("title-fit") && app.includes("letter-gap-") && app.includes("skTitleFitSize") && !app.includes('"SOURCE"') && css.includes(".board.has-focus .sk-step.shown:not(.focus){opacity:1}") && css.includes("scroll-margin-bottom:200px"));
  T("v162 labels match spoken line", app.includes("hw.every(w => lw.includes(w))") && app.includes("boardVisKind(head"));
  T("v162 full-screen readable board", app.includes("SK_SX") && app.includes("SK_SY") && app.includes("sk-title") && css.includes("aspect-ratio:360/640"));
  T("v162 no label-breaking icon filter", !app.includes("skmono") && !app.includes("skBadge") && !app.includes("sk-badge"));
  T("v162 steps hidden until spoken", css.includes(".sk-step{opacity:0") && app.includes("s <= idx"));
  T("v166 plain drawing plus label under", app.includes("skDrawingRect") && app.includes("skLabelRect") && app.includes("label written under it") && !app.includes("skBoxPath") && !app.includes("skCloudPath") && !app.includes("skBurstPath"));
  T("v166 no line touches a word gate", app.includes("line-on-word-") && app.includes("label-touch") && app.includes("skLinkSegments"));
  T("v178 dense rough page fills screen", app.includes("rough explainer = the whole screen") && app.includes("dense: true") && app.includes("sparse-board") && app.includes("board._skBoardH") && app.includes("st.panY") && app.includes("pan the board view"));
  T("v166 larger drawings thinner marker", app.includes("ds: p.s.ds") && app.includes('stroke-width="2.8"') && app.includes('lk.dash ? 1.1 : 1.3'));
  T("v168 clear uniform scale bigger labels", app.includes("const SK_SX = 1.125, SK_SY = 1.125") && app.includes("squeezed every letter tall") && app.includes("fs: p.s.fs"));
  T("v168 both ratios user wins rotation follows", app.includes("function skViewH") && app.includes('r === "16:9") return 202.5') && app.includes('r === "9:16") return 640') && app.includes("board._skRatio") && app.includes("window.innerWidth > window.innerHeight") && app.includes("phone rotates, the board window auto-adjusts"));
  T("v171 reference letterforms smooth marker strokes", app.includes("const SK_GLYPH") && app.includes("function skGlyphText") && app.includes("function skGlyphStroke") && app.includes("function skSmoothD") && app.includes("function skTitleText") && app.includes('"9": [5,') && app.includes("reference labels keep every word the same size") && !app.includes('rotate="${rt}"') && css.includes(".sk-letter-draw"));
  T("v171 meaning accuracy gate", app.includes("meaning-accuracy gate") && app.includes("meaning-${i}") && app.includes("boardVisKind(s) || step.vis"));
  T("v174 letters never touch reference gap gate", app.includes("const SK_REF_GAP = 1.4") && app.includes("function skGlyphLayout") && app.includes("function skGlyphInk") && app.includes("letters must never touch") && app.includes("re-space wider"));
  T("v169 topic forms and meaning animations", app.includes("function skStepForm") && app.includes('"venn", "venn"') && app.includes('"timeline", "timeline"') && app.includes('"coordinate", "coordinate"') && app.includes('"mindmap", "mindmap"') && css.includes(".sk-anim-rise") && css.includes(".sk-anim-spin") && app.includes('data-form="${fm.form}"'));
  T("v169 live stickman acts behaviour on focus", app.includes("function skStickman") && app.includes("function skStickAction") && app.includes('form: "stickman"') && css.includes(".sk-step.focus .sk-stick-walk") && css.includes("@keyframes skLegSwing") && css.includes(".sk-stick-point .sk-arm-r"));
  T("v169 Divi voice honest fallback", app.includes('announceVoiceFail("voiceDiviFallback")') && app.includes("voiceDiviFallback:") && app.includes("lecturerPick(voiceById(S.voiceId))"));
  T("v169 no captions inside lecture room", css.includes(".lecture-room .b-now{position:absolute;width:1px") && css.includes("NO captions inside the lecture room"));
  T("v169 caption picker on video request", app.includes("data-lec-picker") && app.includes("data-cap-style") && app.includes("data-cap-pos") && app.includes("data-lec-bgm") && app.includes("captionStyle: o.captionStyle") && css.includes(".lec-cap-preview.cap-karaoke"));
  T("v169 language mirroring everywhere", SRC.includes("LANGUAGE MIRRORING (hard rule") && SRC.includes('"ta-Latn"') && SRC.includes('"hi-Latn"') && SRC.includes("Romanized Tamil gets Romanized Tamil") && SRC.includes('? "Tamil"'));
  T("v169 Divi lecture voice all supported languages", SRC.includes("Lecture voice-over uses the Divi tool voice") && SRC.includes("divi_lang_unsupported"));
  T("v169 learns day by day", SRC.includes("function learnFromMessage") && SRC.includes("Correction remembered:") && SRC.includes("Preferred visual style:") && SRC.includes("learnFromMessage(env, u.n, cleanText, lang)"));
  T("v169 code-mix replies match user mix", SRC.includes('"te-mix"') && SRC.includes("same mixed style, matching the user's exact language mix"));
  T("v169 self-improve admin permission flow", SRC.includes("function selfImproveSweep") && SRC.includes("pending-admin") && SRC.includes("admin/selfprop/decide") && SRC.includes("917993610173") && SRC.includes("changes herself ONLY after admin permission") && app.includes("data-selfprop-approve"));
  T("v166 big plain title speech bubbles", app.includes("Math.min(32") && app.includes("speech bubble beside the drawing") && !app.includes('skDoodle("star", 180'));
  T("v171 depth spacing modes", app.includes("function skDepthMode") && app.includes('mode === "deep" ? 36') && app.includes("elements must never touch") && app.includes("gap-${i}-${j}"));
  T("no graph grid paper pattern", !app.includes('stroke="#E7D8B8"') && !app.includes('fill="#FFF7E6"'));
  T("user-driven live ask wired", app.includes("b-askinput") && app.includes("b-askbtn") && app.includes("boardLiveAsk") && app.includes("boardLiveModel") && app.includes("liveChanged") && css.includes(".b-ask"));
  T("live user draws wired", app.includes("liveExtras") && app.includes("liveExtra: true") && app.includes("skExpandSteps"));
  /* Ajju 2026-12-07: four live lecture defects — each must be proven
     by a test here, not claimed. Defect 1 stills, defect 2 no voice,
     defect 3 visuals do not match the topic, defect 4 human face on
     a mechanical topic. */
  T("defect 1 live motion keyframes exist", css.includes("@keyframes skdraw") && css.includes("@keyframes skCount") && css.includes("@keyframes skFill") && css.includes("@keyframes skMorph") && css.includes("@keyframes skPop") && css.includes("@keyframes skBreathe") && css.includes(".sk-step.focus .sk-draw"));
  T("defect 1 steps speak while they animate", app.includes("async function boardPlaySteps") && app.includes("boardSpeakStep(board, steps[i], token, pick, i, steps.length)") && app.includes("setBoardFocus(board, v, i); boardPulseStep(board, i)") && app.includes("async function boardPlayVoice") && app.includes("boardLiveStart(board)"));
  T("defect 1 animate on ask wired", app.includes("boardLiveAsk") && app.includes("/animate|animation|kadilin|kadulu|live ga|move cheyu|chalinchu/i") && app.includes("Live ga animate chesthunna"));
  T("defect 2 voice track exists per step", app.includes("function boardNarrationPlan") && app.includes("function boardSpeakStep") && app.includes("boardSpeakKokoro(board, p.text, token, pick2)") && app.includes("boardSpeakSystem(board, p.text, token, pick2)"));
  T("defect 2 voice failure is announced not silent", app.includes("function announceVoiceFail") && app.includes('announceVoiceFail("voiceLoadFail")') && app.includes('announceVoiceFail("voiceNoVoice")') && app.includes("boardSetVoiceUI"));
  T("defect 2 room auto-plays voice on open", app.includes("function boardLiveStart") && app.includes("setTimeout(() => { if (board.isConnected) boardPlayVoice(board); }, 350)") && app.includes('voiceBtn.addEventListener("click", () => boardPlayVoice(board))'));
}
{ // 11) mid-lecture style ask routes to the asked style (worker)
  const w = makeWorld();
  const d = await appChat(w, "photosynthesis mind map style lo cheyu");
  T("style ask -> mindmap", d.visual && d.visual.model === "mindmap", JSON.stringify(d.visual || {}).slice(0, 140));
  const w2 = makeWorld();
  const d2 = await appChat(w2, "oka video cheyu trees style marchu");
  T("video style ask not hijacked", !d2.visual, JSON.stringify(d2).slice(0, 140));
  const w3 = makeWorld();
  const d3 = await appChat(w3, "photosynthesis 16:9 ratio lo explain cheyu");
  T("v168 asked 16:9 ratio stored", d3.visual && d3.visual.ratio === "16:9", JSON.stringify(d3.visual || {}).slice(0, 140));
  const w4 = makeWorld();
  const d4 = await appChat(w4, "photosynthesis reel ratio lo explain cheyu");
  T("v168 asked reel ratio stored", d4.visual && d4.visual.ratio === "9:16", JSON.stringify(d4.visual || {}).slice(0, 140));
}
{ // 12) v173 style-guide lecture board: catalog, matrix, harness
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/app.css", import.meta.url), "utf8");
  const skCode = `const mEsc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");\n`
    + app.slice(app.indexOf("const SK_W ="), app.indexOf("/* v172 (Ajju 2026-12-05): lecturer narration plan"))
    + "\n" + app.slice(app.indexOf("function boardVisKind"), app.indexOf("function boardLiveModel"))
    + "\nreturn { SK_STYLE_CATALOG, SK_STYLE_LOOK, SK_POSE_LIBRARY, skStyleForStep, skStepForm, skNodeSvg, skSvg, skStickIdentity, skPictogramCounts, skLectureIdentities, skExpandSteps };";
  const SK = new Function(skCode)();
  const codes = Object.keys(SK.SK_STYLE_CATALOG);
  T("style catalog A-X complete", codes.length === 24 && "ABCDEFGHIJKLMNOPQRSTUVWX".split("").every(c => codes.includes(c)), codes.join(""));
  T("style catalog entries complete", codes.every(c => { const e = SK.SK_STYLE_CATALOG[c]; return e.code === c && e.name && e.ideas.length && e.form && e.doodle && e.renderer; }));
  const styleOf = s => SK.skStyleForStep(s);
  T("matrix person feeling A/X", ["A", "X"].includes(styleOf({ head: "Sad girl", line: "The girl feels sad and wipes her eyes" })));
  T("matrix process F", styleOf({ head: "Process", line: "This process moves water from roots to leaves" }) === "F");
  T("matrix number P", styleOf({ head: "Students", line: "7 of 10 students choose water" }) === "P");
  T("matrix hidden cause K", styleOf({ head: "Hidden cause", line: "A hidden cause under the surface drives the habit" }) === "K");
  T("matrix recap B/M", ["B", "M"].includes(styleOf({ head: "Recap", line: "Remember the main points together", arc: "recap" })));
  T("matrix opening W", styleOf({ head: "Welcome", line: "Today we open the topic", arc: "opening" }) === "W");
  T("matrix math fraction Q", styleOf({ head: "Fraction", line: "One half plus one quarter makes three quarters" }) === "Q");
  T("matrix system N", styleOf({ head: "System", line: "Inside the system, input moves through modules to output" }) === "N");
  const photo = { title: "Photosynthesis", style: "flow", cards: [{ head: "Sunlight", line: "aaku surya velugu theesukuntundhi" }, { head: "Water", line: "verlu neeru theesukuntayi" }, { head: "Air", line: "aaku gaali theesukuntundhi" }, { head: "Food", line: "aaku aaharam thayaru chesthundhi" }, { head: "Oxygen", line: "mokka gaali vaduluthundhi" }, { head: "Plant", line: "mokka pedhadhi ga peruguthundhi" }], details: [{ head: "Leaf", line: "aaku lo chinna kitchen laaga pani jaruguthundhi" }, { head: "Root", line: "verlu neeru aaku varaku pampisthayi" }] };
  const water = { title: "Water Cycle", style: "flow", cards: [{ head: "Evaporation", line: "Sun heat turns water into vapour" }, { head: "Condensation", line: "Vapour cools and forms a cloud" }, { head: "Precipitation", line: "Water falls as rain to the earth" }, { head: "Collection", line: "Rain collects in rivers and seas" }, { head: "Cycle repeats", line: "The water cycle repeats again and again" }], details: [{ head: "Sun", line: "Sun heat starts the cycle" }, { head: "Cloud", line: "Clouds carry water in the air" }] };
  const photoBoard = SK.skSvg(photo, {}), waterBoard = SK.skSvg(water, {});
  /* Ajju 2026-12-07 defects 1 + 3 + 4 (functional, via the real board
     renderer): a lecture expands to >=30 tiny steps, and a mechanical
     topic renders the blueprint with no human face and clean gates. */
  { const long = "Sunlight leaf surface meeda paduthundhi food thayaru chesthundhi oxygen vasthundhi plant peruguthundhi";
    const steps12 = Array.from({ length: 8 }, (_, i) => ({ head: "Point " + (i + 1), line: long, vis: "leaf" }));
    const expanded = SK.skExpandSteps(steps12, "normal");
    T("defect 1 lecture expands to at least 30 tiny steps", expanded.length >= 30, String(expanded.length)); }
  { const bw = makeWorld();
    const bd = await appChat(bw, "Bike ela run avthundhi visual fa chupinchu");
    const mech = bd.visual && SK.skSvg(bd.visual, {});
    T("defect 4 rendered blueprint has no human face", !!(mech && mech.svg && !/sk-stick|face|skStickFace/.test(mech.svg)), mech ? mech.svg.slice(0, 120) : "no visual");
    T("defect 4 rendered blueprint shows the real parts", !!(mech && mech.svg && ["mech-piston", "mech-crank", "mech-spark", "mech-chain", "mech-wheel", "mech-flow"].every(c => mech.svg.includes(c))), mech ? mech.format : "no visual");
    T("defect 3 mech visual passes the board gates", !!(mech && mech.issues.length === 0), mech ? mech.issues.join(",") : "no visual"); }
  T("board harness Photosynthesis issues []", photoBoard.issues.length === 0, photoBoard.issues.join(","));
  T("board harness Water Cycle issues []", waterBoard.issues.length === 0, waterBoard.issues.join(","));
  T("board steps carry catalog styles", /data-style="W"/.test(photoBoard.svg) && /data-style="O"/.test(waterBoard.svg));
  const node = { x: 160, y: 168, w: 190, h: 164, fs: 18, ds: 88, icon: true, shape: "box" };
  const nodeSvg = (s, i = 1) => SK.skNodeSvg(node, s, i, 5);
  T("style P pictogram counts", SK.skPictogramCounts({ head: "Students", line: "7 of 10 students choose water" }).filled === 7 && nodeSvg({ head: "Students", line: "7 of 10 students choose water" }).includes('data-style="P"'));
  T("style C marker tip", nodeSvg({ head: "Watch", line: "Watch the teacher draw the leaf" }).includes("sk-marker-tip"));
  T("style W opening frame", nodeSvg({ head: "Sunlight", line: "Leaf takes sunlight" }, 0).includes('data-style="W"'));
  T("style Q fraction renderer", nodeSvg({ head: "Fraction", line: "One half plus one quarter makes three quarters" }).includes('data-style="Q"'));
  T("style V evidence renderer", nodeSvg({ head: "Study", line: "A study in 2024 found strong proof" }).includes('data-style="V"'));
  T("stick identity marks", SK.skStickIdentity({ head: "Mother", line: "Mother wipes her eyes" }) === "mother" && SK.skStickIdentity({ head: "Girl", line: "Girl asks mother" }) === "girl" && SK.skStickIdentity({ head: "King", line: "King sits" }) === "king" && SK.skStickIdentity({ head: "Researcher", line: "Researcher studies" }) === "researcher");
  T("stick pose library", ["stand", "head-down", "chest-out", "shrug", "point", "wipe-eyes", "kneel", "walk", "arms-crossed", "hug", "look-at-viewer", "think"].every(p => SK.SK_POSE_LIBRARY[p]));
  T("lecture identity consistent", SK.skLectureIdentities([{ head: "Mother", line: "Mother smiles" }, { head: "She", line: "She adjusts" }])[1] === "mother");
  T("v178 dense board plain black rough page", !photoBoard.svg.includes("sk-stage") && !/#EFF6FF|#2E86DE|#14141F/.test(photoBoard.svg + waterBoard.svg) && nodeSvg({ head: "Point", line: "A clear point to explain", styleCode: "W" }, 1).includes("#14141F"));
  T("board sketchnote stays black marker", !/#F2B60E|#CD3E40|#78C8FF|#26262F|#14141F/i.test(nodeSvg({ head: "Recap", line: "Remember the main points together", arc: "recap" }, 2)));
  const lookBgs = new Set(Object.values(SK.SK_STYLE_LOOK).map(l => l.bg + l.ink + l.accent));
  T("style looks all distinct palettes", lookBgs.size >= 20, String(lookBgs.size));
  T("every style renders its stage", "ABCDEFGHIJKLMNOPQRSTUVWX".split("").every(c => nodeSvg({ head: "Point", line: "A clear point to explain", styleCode: c }, 1).includes(`data-style="${c}"`) && nodeSvg({ head: "Point", line: "A clear point to explain", styleCode: c }, 1).includes("sk-stage")));
  T("live sync anticipation + beat", app.includes("SK_ANTICIPATION_MS = 200") && app.includes("boardStartStepBeats") && app.includes("boardPulseStep") && css.includes("skStickBreathe") && css.includes("prefers-reduced-motion:reduce){.sk-stick"));
}
console.log(`\nvisualtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

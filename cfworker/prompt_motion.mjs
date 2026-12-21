// Prompt Motion capability for Julie (Ajju 2026-12-20, reel DhFgbJVRV-9).
// Worker-compatible, zero deps. Julie herself: find entry -> safety/license
// gate -> customize internally -> render with her OWN free motion engine.
// NEVER: paid-Claude dependency, bulk prompt copying/republishing, blind
// `npx skills add` install, "400+" claim (site says 248), still-image motion,
// dashboard-instead-of-output. Credit the entry creator; commercial use =
// check creator terms.
export const PM_INDEX_URL = "https://prompt-motion.com/llms.txt";
export const PM_CACHE_TTL_MS = 6 * 3600 * 1000; // gentle: cache, never poll
export const PM_RULES = "PROMPT-MOTION (Ajju 2026-12-20): user topic maatrame ichina, leda Prompt Motion link/entry ichi use cheyu anna, Julie herself prompt-motion.com lo saraina entry vethiki (llms.txt index, cache tho), creator credit tho reference ga theeskoni, user topic/brand/colours ki customize chesi, 9:16, captions 3-5 words small, text subject meedha veyyakunda empty space lo, real motion (stills kaadhu), thana own free motion engine (HTML/ffmpeg) tho MP4 render chesi, frame QC (clip/overlap/alignment) chesi fix loop tho deliver cheyyali. Paid Claude meedha depend avvakudadhu, user prompt copy cheyyalsina pani ledhu, skill entries (npx install) blind ga install cheyyakudadhu — scan chesi risky held, prompts anni bulk copy/republish cheyyakudadhu, 248 videos (400+ kaadhu), commercial use ki creator terms check cheyyali.";

const NEG = /\b(vaddu|vaddhu|oddu|cheyyaku|cheyaku|cheyyoddu|cheyoddu|kaadhu|kadhu|aapu|aapeyi|stop|cancel|never)\b|don't|\bdo\s+not\b/i;
const ORDER = /\b(cheyu|cheyyi|chey|chesi\s+pettu|pettu|use\s+cheyu|vaadu|vaduko|make|create|build|render|theesuko|theeskoni|thisukoni)\b/i;
const QUESTION = /\b(avdha|avuthundha|enti|emiti|ela|enduku|can\s+you|cheyagalava)\b/i;

export function pmIntent(text) {
  const raw = String(text || "").trim();
  const t = raw.toLowerCase();
  if (!t || NEG.test(t)) return null;
  const urlM = raw.match(/https?:\/\/(?:www\.)?prompt-motion\.com\/[^\s)]*/i);
  const named = /prompt[\s-]?motion/.test(t);
  if (!urlM && !named) return null;
  const rest = urlM ? t.replace(urlM[0].toLowerCase(), " ") : t;
  if (QUESTION.test(rest) && !ORDER.test(rest)) return null; // question, not order
  if (!ORDER.test(rest)) return null; // bare link / mention = browse, not order
  const style = /kinetic/.test(t) ? "kinetic-type"
    : /chart|graph|stats|numbers/.test(t) ? "charts"
    : /phone|mobile|app\s*promo/.test(t) ? "phone"
    : /diagram|explainer|explain/.test(t) ? "diagrams"
    : /particle/.test(t) ? "particles"
    : /character|mascot/.test(t) ? "characters"
    : /product|launch|ui\b/.test(t) ? "product-ui" : null;
  return { kind: "prompt-motion", url: urlM ? urlM[0] : null, style, request: raw.slice(0, 600) };
}

export function pmParseIndex(txt) {
  const entries = [], topics = [];
  let section = "";
  for (const line of String(txt || "").split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+)/); if (h) { section = h[1].trim().toLowerCase(); continue; }
    const m = line.match(/^-\s+\[([^\]]+)\]\((https:\/\/prompt-motion\.com\/[^)\s]+)\)(?::\s*(.*))?/);
    if (!m) continue;
    const [, title, url, rest = ""] = m;
    if (section === "topics") { topics.push({ title, url, slug: url.split("/tags/")[1] || "" }); continue; }
    if (section !== "videos") continue;
    const by = rest.match(/by\s+(@[\w.-]+)/i);
    entries.push({ title, url, creator: by ? by[1] : null,
      kind: /\bskill\b/i.test(rest) ? "skill" : "prompt" });
  }
  const countM = String(txt || "").match(/It has (\d+) videos/);
  return { entries, topics, declaredCount: countM ? Number(countM[1]) : null };
}

const SYN = { "kinetic-type": ["kinetic", "type", "typography", "title"],
  charts: ["chart", "graph", "stats", "dashboard", "data"],
  phone: ["phone", "mobile", "app"], diagrams: ["diagram", "explainer", "explained", "flow"],
  particles: ["particle", "glow"], characters: ["character", "mascot", "cat", "creature"],
  "product-ui": ["product", "launch", "ui", "promo", "showcase"] };

export function pmSelect(entries, query, style) {
  const q = String(query || "").toLowerCase();
  const words = [...new Set([...q.split(/[^a-z0-9]+/).filter(w => w.length > 2),
    ...(SYN[style] || [])])];
  let best = null;
  for (const e of entries || []) {
    const title = e.title.toLowerCase();
    let score = words.reduce((s, w) => s + (title.includes(w) ? 2 : 0), 0);
    if (style && (SYN[style] || []).some(w => title.includes(w))) score += 3;
    if (e.kind === "prompt") score += 1; // prefer prompt; skill = install risk
    if (!best || score > best.score) best = { entry: e, score };
  }
  return best && best.score > 0 ? best.entry : (entries || []).find(e => e.kind === "prompt") || null;
}

export function pmSafetyGate(entry, promptText = "") {
  const held = [];
  const txt = String(promptText || "");
  if (entry && entry.kind === "skill") held.push("skill entry: installable external instructions — scan first, never blind-install (npx skills add / repo) in Julie or on user device");
  if (/\bnpx\s+skills\s+add\b|curl[^|]*\|\s*(sh|bash)|wget[^|]*\|\s*(sh|bash)|\brm\s+-rf\b/i.test(txt))
    held.push("install/pipe-to-shell command in prompt text — held, never run");
  return { ok: held.length === 0, held,
    credit: entry ? `Reference: "${entry.title}" by ${entry.creator || "creator"} via Prompt Motion (${entry.url})` : null,
    licenseNote: "Prompt belongs to its creator; copy/customize per site FAQ, commercial use: check creator terms. Adapt/originalize, never bulk-republish." };
}

export function pmChunkCaptions(text, max = 4) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i += max) out.push(words.slice(i, i + max).join(" "));
  return out; // 3-5 words on screen, small (Ajju 2026-12-20)
}

export function pmCustomize({ entry, topic, brand = "", colors = "", durationSec = 15, aspect = "9:16", script = "" }) {
  const gate = pmSafetyGate(entry);
  return { held: !gate.ok, gate, entry, topic: topic || brand || "Julie",
    brief: [
      `Motion graphics video, ${aspect}, ${durationSec}s, real moving graphics (never still images held).`,
      `Topic: ${topic || brand}. Brand: ${brand || topic}. Colours: ${colors || "brand colours, clean contrast"}.`,
      entry ? `Style reference ONLY (adapt/originalize, do not copy prompt verbatim): ${entry.title} ${entry.url}` : "No entry matched: original kinetic-type style.",
      "Captions: Telugu/Romanized, max 3-5 words on screen at a time, small; text only in empty space, never on the main subject; text itself animates (kinetic).",
      "Render with Julie's own free engine (HTML/ffmpeg/Remotion/HyperFrames already in Julie). No paid Claude, no user prompt-copying, no technical step for the user.",
      "QC before delivery: alignment grid, no clipped/overlapping text boxes, no dead bottom space, motion in every scene; fix loop until pass.",
      gate.credit || "", gate.licenseNote,
    ].join("\n"),
    captions: pmChunkCaptions(script || topic || "") };
}

export function pmQc(scenes, W = 1080, H = 1920) {
  const fails = [];
  (scenes || []).forEach((s, i) => {
    if (!s.motion) fails.push(`scene ${i}: no real motion (still image)`);
    if (s.caption && s.caption.trim().split(/\s+/).length > 5) fails.push(`scene ${i}: caption >5 words`);
    for (const b of s.boxes || []) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H) fails.push(`scene ${i}: box clipped`);
    }
    const bs = s.boxes || [];
    for (let a = 0; a < bs.length; a++) for (let b = a + 1; b < bs.length; b++) {
      const A = bs[a], B = bs[b];
      if (A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h)
        fails.push(`scene ${i}: boxes ${a}/${b} overlap`);
    }
  });
  return { pass: fails.length === 0, fails };
}

let _cache = null;
export async function pmFetchIndex(fetchFn = fetch, now = Date.now()) {
  if (_cache && now - _cache.at < PM_CACHE_TTL_MS) return { ..._cache.data, cached: true };
  const r = await fetchFn(PM_INDEX_URL, { headers: { "user-agent": "Mozilla/5.0 (Julie; prompt-motion reference)" } });
  if (!r.ok) throw new Error("prompt-motion index HTTP " + r.status);
  const data = pmParseIndex(await r.text());
  _cache = { at: now, data };
  return { ...data, cached: false };
}

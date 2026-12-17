// v177 voice live-talk rig tests (local only — no live polling).
// Extracts the pure helpers + speakSystem from app/app.js and drives them
// with fake speechSynthesis / recognition results. Ajju's phone proof
// remains final; this proves wiring, language choice and error mapping.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("./app/app.js", import.meta.url), "utf8");
const idx = readFileSync(new URL("./app/index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("./app/sw.js", import.meta.url), "utf8");

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };

const block = app.slice(app.indexOf("/* VOICEFIX-BEGIN"), app.indexOf("/* VOICEFIX-END */"));
const picker = app.slice(app.indexOf("const SYS_FEMALE_NAMES"), app.indexOf("/* v172: lecture speaking"));
ok("extract: VOICEFIX block present", block.includes("function speakSystem") && block.includes("function detectReplyLang"));
ok("extract: system voice picker present", picker.includes("function pickSystemVoice"));

function makeCtx(voices) {
  const spoken = [], announced = [];
  const ctx = {
    console, setTimeout, clearTimeout, Promise,
    S: { lang: "en" },
    VOICES: [
      { id: "house-julie", gender: "F" }, { id: "f-adult-priya", gender: "F" }, { id: "m-adult-ravi", gender: "M" },
    ],
    waitVoices: async () => voices,
    announceVoiceFail: k => announced.push(k),
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: {
      speaking: false, pending: false,
      cancel() {},
      speak(u) { spoken.push(u); setTimeout(() => u.onend && u.onend(), 0); },
    },
  };
  ctx.window = ctx; ctx.speak = function () {}; ctx.speak.last = {};
  vm.createContext(ctx);
  vm.runInContext(picker + "\n" + block, ctx);
  return { ctx, spoken, announced };
}

const TE = { name: "Google Telugu", lang: "te-IN" }, EN = { name: "Google English India", lang: "en-IN" }, HI = { name: "Google Hindi", lang: "hi-IN" };

// --- language choice ---
{
  const { ctx } = makeCtx([TE, EN]);
  ok("lang: Telugu script -> te", ctx.detectReplyLang("సరే, నేను చేస్తా", "en") === "te");
  ok("lang: Romanized Telugu -> te", ctx.detectReplyLang("Sare, nenu ippudu chestha, konchem wait cheyyi", "en") === "te");
  ok("lang: English -> en", ctx.detectReplyLang("I will check that for you right now", "te") === "en");
  ok("lang: Romanized Hindi -> hi", ctx.detectReplyLang("Theek hai, main abhi karta hoon", "en") === "hi");
  ok("lang: Devanagari -> hi", ctx.detectReplyLang("ठीक है, मैं करता हूँ", "en") === "hi");
  ok("ttsWant: te starts te-IN with en fallback", ctx.ttsWantFor("te")[0] === "te-IN" && ctx.ttsWantFor("te").includes("en-IN"));
  ok("ttsWant: en starts en-IN", ctx.ttsWantFor("en")[0] === "en-IN");
}

// --- recognition result + error handling ---
{
  const { ctx } = makeCtx([]);
  const results = [{ isFinal: false, 0: { transcript: "hey julie" } }, { isFinal: true, 0: { transcript: "video cheyyi" } }];
  const t1 = ctx.extractTranscript(results, 0);
  ok("recognition: final transcript extracted", t1.final === "video cheyyi", JSON.stringify(t1));
  const t2 = ctx.extractTranscript([{ isFinal: false, 0: { transcript: "cheppu" } }], 0);
  ok("recognition: interim kept for submit-on-end", t2.interim === "cheppu" && t2.final === "");
  ok("error: not-allowed -> micDenied", ctx.srErrorKey("not-allowed") === "micDenied");
  ok("error: network -> vErrNet (was swallowed)", ctx.srErrorKey("network") === "vErrNet");
  ok("error: no-speech -> vErrNoSpeech (was swallowed)", ctx.srErrorKey("no-speech") === "vErrNoSpeech");
  ok("error: audio-capture -> vErrMic", ctx.srErrorKey("audio-capture") === "vErrMic");
  ok("error: language-not-supported -> vErrLang", ctx.srErrorKey("language-not-supported") === "vErrLang");
  ok("error: aborted (own stop) -> null", ctx.srErrorKey("aborted") === null);
  ok("error: unknown -> vErrGeneric", ctx.srErrorKey("weird") === "vErrGeneric");
}

// --- chunking ---
{
  const { ctx } = makeCtx([]);
  const long = ("Sare cheyyi. " + "Nenu ippudu video chestha, konchem wait cheyyi. ").repeat(6);
  const chunks = ctx.chunkSpeech(long);
  ok("chunk: long reply split under 180 chars", chunks.length > 1 && chunks.every(c => c.length <= 180), chunks.map(c => c.length).join(","));
  ok("chunk: short reply stays one chunk", ctx.chunkSpeech("Sare.").length === 1);
}

// --- reply-to-speech wiring ---
{
  const { ctx, spoken } = makeCtx([EN, TE]);
  const okSpeak = await ctx.speakSystem("Sare, nenu ippudu chestha, konchem wait cheyyi", { gender: "F", rate: 1, pitch: 1 });
  ok("speak: Romanized Telugu reply spoken by te-IN voice", okSpeak === true && spoken.length >= 1 && spoken[0].voice === TE, spoken[0] && spoken[0].voice.lang);
  ok("speak: utterance lang matches voice", spoken[0].lang === "te-IN");
}
{
  const { ctx, spoken } = makeCtx([EN]); // no te-IN voice installed
  const okSpeak = await ctx.speakSystem("Sare, nenu ippudu chestha", { gender: "F", rate: 1, pitch: 1 });
  ok("speak: missing te-IN falls back to closest voice, not silence", okSpeak === true && spoken[0].voice === EN);
}
{
  const { ctx, announced } = makeCtx([]);
  const okSpeak = await ctx.speakSystem("Sare cheyyi", { gender: "F" });
  ok("speak: zero voices -> honest voiceNoVoice", okSpeak === false && announced.includes("voiceNoVoice"));
}
{
  const { ctx, spoken } = makeCtx([EN, HI]);
  const okSpeak = await ctx.speakSystem("I will check that for you right now", { gender: "F", rate: 1, pitch: 1 });
  ok("speak: English reply uses en-IN voice", okSpeak === true && spoken[0].voice === EN);
}

// --- gender-correct picker regression (v172) ---
{
  const { ctx } = makeCtx([]);
  const list = [{ name: "Google Heera", lang: "en-IN" }, { name: "Google Ravi", lang: "en-IN" }];
  const v = ctx.pickSystemVoice(list, { id: "m-adult-ravi", gender: "M" }, ["en-IN"]);
  ok("picker: male pick never lands on known female voice", v && v.name === "Google Ravi");
}

// --- static wiring checks on the patched app ---
ok("wiring: speak() live branch before house async route", app.indexOf("opts.preview") > -1 && app.indexOf("speakSystem(clean, pick)") < app.indexOf('voice/speak'));
ok("wiring: picker previews keep preview path", (app.match(/preview: true/g) || []).length >= 2);
ok("wiring: orb click no longer silently returns without SR", !app.includes('if (!SR) return; if (VA.state === "listen")'));
ok("wiring: onerror maps through srErrorKey", app.includes("srErrorKey(e.error)"));
ok("wiring: tap-to-talk single-shot (continuous only in wake)", app.includes('r.continuous = mode === "wake"'));
ok("wiring: stop control wired", app.includes('$("#vStopBtn")') && app.includes("function vaStopTalk"));
ok("wiring: voice text form submits to vaCommand", app.includes('$("#vTextForm")') && app.includes("vaCommand(text)"));
ok("wiring: recorder voice-screen catch shows netErr", app.includes('$("#vReply").textContent = t("netErr"); setVState(vaIdleState());'));
ok("wiring: index has stop button + text input", idx.includes('id="vStopBtn"') && idx.includes('id="vTextInput"'));
const appV = (app.match(/const APP_V = "(julie-v\d+)"/) || [])[1];
ok("wiring: APP_V matches sw.js version", !!appV && sw.includes('"' + appV + '"'));
ok("wiring: stop cancels a pending think reply", app.includes("VA.cmdSeq++") && app.includes("seq !== VA.cmdSeq"));
ok("wiring: stop during speak blocks voice-first follow-up", app.includes("if (VA.userStopped) { VA.userStopped = false; return; }"));
ok("wiring: non-fatal error with wake on really resumes wake listening", app.includes('else if (VA.on) vaListen("wake"); // error stays on screen'));
ok("wiring: all 4 languages carry the new error keys", (app.match(/vErrNet:/g) || []).length === 4 && (app.match(/vErrNoSpeech:/g) || []).length === 4 && (app.match(/vStop:/g) || []).length === 4);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

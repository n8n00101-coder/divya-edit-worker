// Voice-control box (Code Puzzle block) — Ajju 2026-12-23 01:15 IST
// Joyride v0.1.27 scan nunchi clean patterns maatrame: voice session
// start/stop, mute, status, confirm-before-action. Joyride brain
// OpenAI Skydive/ChatGPT Pro (paid), screen+mic OpenAI ki velthayi,
// main screen control — avi HOLD, Julie lo vaddu. Ikkada free route:
// voice order text (STT phone/browser free) -> intent -> action routing.
// Telugu/Romanized commands. Risky action ki confirm compulsory.
// Stop command eppudu pani cheyyali. False-done ledhu.
import { cleanInput, WALL } from './codepuzzle.mjs';

export const VOICE_BLOCK = {
  name: 'voice-control',
  version: 1,
  status: 'ready',
  proof: 'rig',
  purpose: 'Voice order -> intent -> action routing: Telugu/Romanized commands, confirm before risky, stop command, status chat/voice',
  in: ['voice order text'],
  out: ['intent', 'action route', 'status text'],
  test: 'node cfworker/voicecontroltest.mjs',
  edge: {
    input: ['voice order text'],
    output: ['intent', 'action route', 'status text'],
    error: 'simple Telugu wall cheppali, false-done ledhu, exact ga ekkada aagindho',
    test: 'node cfworker/voicecontroltest.mjs',
    version: 1,
    plug: 'codepuzzle-edge-v1',
  },
};

// Risky intents: confirm lekunda execute kaakudadhu.
const RISKY = ['send', 'pay', 'delete', 'post', 'call-contact'];
const RULES = [
  { intent: 'stop', re: /\b(stop|aapu|aapeyu|bandh|vaddu|cancel)\b/i, risky: false },
  { intent: 'mute', re: /\b(mute|mic off|mic aapu)\b/i, risky: false },
  { intent: 'unmute', re: /\b(unmute|mic on|mic open)\b/i, risky: false },
  { intent: 'status', re: /\b(status|em chesthunnav|ayindha|progress)\b/i, risky: false },
  { intent: 'open-app', re: /\b(open|teruvu|start cheyu)\b.*\b(youtube|instagram|whatsapp|app)\b/i, risky: false },
  { intent: 'search', re: /\b(search|veduku|chudu)\b/i, risky: false },
  { intent: 'play', re: /\b(play|pettu|vinipinchu)\b/i, risky: false },
  { intent: 'build-app', re: /\b(app|game)\b.*\b(build|cheyu|ivvu)\b|\bbuild\b.*\b(app|game)\b/i, risky: false },
  { intent: 'send', re: /\b(send|pampu|message cheyu)\b/i, risky: true },
  { intent: 'pay', re: /\b(pay|payment|dabbu pampu|money)\b/i, risky: true },
  { intent: 'delete', re: /\b(delete|teeseyu|remove)\b/i, risky: true },
  { intent: 'post', re: /\b(post|upload cheyu|publish)\b/i, risky: true },
  { intent: 'call-contact', re: /\b(call cheyu|phone cheyu)\b/i, risky: true },
];

// Voice order -> intent. Teliyakapothe honest wall, guess cheyyakudadhu.
export function voiceIntent(raw) {
  const text = cleanInput(raw, 500).trim();
  if (!text) return { ok: false, wall: 'Nee maata vinipinchaledhu. Malli cheppu.' };
  for (const r of RULES) {
    if (r.re.test(text)) {
      return {
        ok: true, intent: r.intent, order: text,
        risky: r.risky || RISKY.includes(r.intent),
        needsConfirm: r.risky || RISKY.includes(r.intent),
        status: r.intent === 'stop' ? 'Aapesanu.' : `Artham ayindhi: ${r.intent}.`,
      };
    }
  }
  return { ok: false, wall: 'Artham kaaledhu. Inko vidhanga cheppu, nenu chestha.' };
}

// Session: Joyride pattern start/stop/mute/status — kaani Julie brain
// free, screen/mic bayataki vellavu, main screen control ledhu.
export function createVoiceSession() {
  let state = 'idle'; // idle | listening | muted | stopped
  let pending = null;
  return {
    get state() { return state; },
    start() { state = 'listening'; return { ok: true, status: 'Vintunna, cheppu.' }; },
    stop() { state = 'stopped'; pending = null; return { ok: true, status: 'Aapesanu.' }; },
    mute() { if (state === 'listening') state = 'muted'; return { ok: true, status: 'Mic mute chesa.' }; },
    unmute() { if (state === 'muted') state = 'listening'; return { ok: true, status: 'Vintunna, cheppu.' }; },
    // Voice order routing. Risky aithe confirm aduguthundhi, execute kaadhu.
    order(raw) {
      try {
        if (state === 'stopped' || state === 'idle')
          return { ok: false, wall: 'Voice session start kaaledhu. Mundhu start cheppu.' };
        if (state === 'muted')
          return { ok: false, wall: 'Mic mute lo undhi. Unmute cheppu.' };
        const v = voiceIntent(raw);
        if (!v.ok) return v;
        if (v.intent === 'stop') return this.stop();
        if (v.intent === 'mute') return this.mute();
        if (v.intent === 'unmute') return this.unmute();
        if (v.needsConfirm) {
          pending = v;
          return { ok: true, intent: v.intent, needsConfirm: true, execute: false,
            status: `Idhi confirm cheyyali: "${v.order}". Avunu ante "avunu cheyu" ani cheppu.` };
        }
        return { ok: true, intent: v.intent, execute: true, route: v.intent, status: v.status };
      } catch { return { ok: false, wall: WALL }; }
    },
    // Confirm: "avunu cheyu" maatrame pending ni execute chesthundhi.
    confirm(raw) {
      const text = cleanInput(raw, 200).trim().toLowerCase();
      if (!pending) return { ok: false, wall: 'Confirm cheyyalsindhi em ledhu.' };
      if (/\b(vaddu|stop|aapu|cancel|kaadhu)\b/.test(text)) {
        pending = null; return { ok: true, execute: false, status: 'Sare, cheyyaledhu.' };
      }
      if (!/\b(avunu|yes|cheyu|ok)\b/.test(text))
        return { ok: false, wall: 'Avunu aa kaadha clear ga cheppu.' };
      const v = pending; pending = null;
      return { ok: true, intent: v.intent, execute: true, route: v.intent, status: 'Sare, chesthunna.' };
    },
  };
}

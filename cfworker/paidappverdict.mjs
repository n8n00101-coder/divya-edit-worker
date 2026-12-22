// Paid-app verdict awareness (Ajju reel 2026-12-23, canivibecodeit.com scan).
// Subscription mundhu check: YES build free, KINDA sagam, NOT REALLY honest wall.
// Verdict reference maatrame; final proof Code Puzzle green gate.
export const PAID_APP_VERDICTS = {
  "linktree": "YES", "tally": "YES", "todoist": "YES", "typefully": "YES",
  "granola": "YES", "wispr flow": "YES", "ilovepdf": "YES", "invoice ninja": "YES",
  "calendly": "KINDA", "notion": "KINDA", "capcut": "KINDA", "canva": "KINDA",
  "buffer": "KINDA", "trello": "KINDA", "grammarly": "KINDA",
  "shopify": "NOT REALLY", "chatgpt": "NOT REALLY", "claude": "NOT REALLY",
  "spotify": "NOT REALLY", "midjourney": "NOT REALLY", "figma": "NOT REALLY",
  "elevenlabs": "NOT REALLY", "salesforce": "NOT REALLY",
};
export function paidAppVerdict(order) {
  const t = String(order || "").toLowerCase();
  for (const [app, verdict] of Object.entries(PAID_APP_VERDICTS)) {
    if (t.includes(app)) {
      const action = verdict === "YES" ? "build-free"
        : verdict === "KINDA" ? "build-part-honest" : "honest-wall-alternative";
      return { ok: true, app, verdict, action, checkSite: "https://canivibecodeit.com/" };
    }
  }
  return { ok: false, app: null, verdict: "UNKNOWN", action: "check-site-first", checkSite: "https://canivibecodeit.com/" };
}
export function verdictReplyTe(r) {
  if (!r || r.verdict === "UNKNOWN") return "Mundhu canivibecodeit.com lo ee app verdict check chestha, tarvatha cheptha.";
  if (r.verdict === "YES") return `${r.app} subscription vadhu — idhi free ga build cheyochu, nene build chesi istha.`;
  if (r.verdict === "KINDA") return `${r.app} sagam build cheyochu — em avuthundho em avvadho clear ga cheppi build chestha.`;
  return `${r.app} ippudu build cheyyalemu — fake clone ivvanu, free alternative chupistha.`;
}

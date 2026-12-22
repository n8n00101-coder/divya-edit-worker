// IG trial reel + languages translations + schedule (2026-12-22).
// Pure readers extracted from divya.js; no network, no post.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
function seg(a, b) { const i = SRC.indexOf(a), j = SRC.indexOf(b, i); if (i < 0 || j < 0) { console.log("segment missing", a); process.exit(1); } return SRC.slice(i, j); }
const F = new Function(
  seg("// IG-TRIAL-TRANSLATE-DEC22 start", "// IG-TRIAL-TRANSLATE-DEC22 end") +
  seg("function igPostOpts(o = {}) {", "// UPLOAD-TEST-DEC15 start") +
  "\nreturn { igTrialTranslatePlan, igTrialTranslateGoal, igTrialTranslateLine, igPostOpts, IG_TRANSLATE_LANGS };")();
let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const P = F.igTrialTranslatePlan;

// triggers incl. Ajju spelling + Romanized Telugu
ck("trial reel", P("video 1 trial reel ga upload cheyu").trial === true);
ck("trail reel spelling", P("trail reel ga pettu").trial === true);
ck("languages translations on chesi", P("languages translations on chesi upload cheyu").translations === true);
ck("anni bhashalu", P("anni bhashalu translations on cheyu").translations === true);
ck("translate voice", P("translate voice on chesi schedule cheyu").translations === true);
ck("combined+schedule", (() => { const p = P("video 1 trial reel ga, languages translations on chesi, repu 7 ki schedule cheyu"); return p.trial && p.translations && /repu|schedule/.test(p.schedule) && p.route === "mini"; })());
ck("14 langs", F.IG_TRANSLATE_LANGS.length === 14 && F.IG_TRANSLATE_LANGS.includes("Telugu") && F.IG_TRANSLATE_LANGS.includes("Korean"));
// negations per setting
ck("trial vaddu translations maatrame", (() => { const p = P("trial vaddu, languages translations maatrame on chesi upload cheyu"); return !p.trial && p.translations; })());
ck("translations vaddu trial maatrame", (() => { const p = P("translations vaddu, trial reel maatrame upload cheyu"); return p.trial && !p.translations; })());
ck("question not order", (() => { const p = P("trial reel ante enti?"); return !p.trial && !p.translations; })());
ck("plain upload untouched", (() => { const p = P("video 1 youtube lo upload cheyu"); return !p.trial && !p.translations && p.route === ""; })());

// mini goal checklist fits phone-task 500 cap, carries every setting
const goal = F.igTrialTranslateGoal(P("trial reel languages translations on chesi repu 7 ki schedule cheyu"), "video 1");
ck("goal <=1400 phone cap", goal.length <= 1400 && goal.length > 500);
for (const w of ["Eligibility first", "public", "200+", "Trial ON", "Share to everyone automatically ON", "72h", "Translate voice ON", "14 languages", "Captions sticker", "Show captions ON", "audience public", "Schedule", "Asia/Kolkata", "Drafts and trial reels", "normal post vaddu"])
  ck("goal has " + w, goal.includes(w));
ck("goal no schedule invent", F.igTrialTranslateGoal(P("trial reel upload cheyu"), "v").includes("invent cheyyaku"));

// confirm line names settings + mini + wall
const line = F.igTrialTranslateLine(P("trial reel translations on chesi upload cheyu"), false);
ck("line settings", /Trial ON/.test(line) && /Translate voice ON/.test(line) && /Telugu/.test(line) && /mini/.test(line) && /normal post cheyyadhu/.test(line));

// API opts: trial/translations named unsupported, never in body
const o = F.igPostOpts({ trial: true, translation: true });
ck("api body no trial_params drop", !("trial_params" in o.body));
ck("api unsupported named", o.unsupported.some(x => x.option === "trial") && o.unsupported.some(x => x.option === "translation"));
ck("api reason honest", /trial_params/.test(o.unsupported.find(x => x.option === "trial").reason));

// wiring: rule in both prompts, confirm carries plan, runUpload mini before API
ck("rule defined+2 prompts", (SRC.match(/IG_TRIAL_TRANSLATE_RULE/g) || []).length >= 3);
ck("pend carries igTrial", SRC.includes("igTrial: plan.igTrial"));
ck("runUpload mini branch", SRC.indexOf("igTrialTranslateGoal(pend.igTrial") > 0 && SRC.indexOf("igTrialTranslateGoal(pend.igTrial") < SRC.indexOf("const r = await doPostInstagram(env, u.n, { job: pend.job"));
ck("screen goal checklist", SRC.includes("igTrialTranslateGoal(igTT2, r.goal,"));
ck("phone driver wall rule", SRC.includes("IG TRIAL/TRANSLATE RULE"));
ck("build bumped", /JULIE_BUILD = "2026-12-22-integrate-40"/.test(SRC));

// burned captions (Ajju 2026-12-22): present -> no sticker/Show OFF,
// absent -> add, unknown -> check first; translate stays ON always
const bp = P("trial reel languages translations on chesi upload cheyu, captions already video lone unnayi");
ck("burned present plan", bp.burnedCaptions === true && bp.captionsAction === "skip-double" && bp.translations === true);
const bg = F.igTrialTranslateGoal(bp, "video 1");
ck("burned present goal no double", bg.includes("Captions sticker VADDU") && bg.includes("Show captions OFF") && !bg.includes("Show captions ON") && bg.length <= 1400);
ck("burned present translate still ON", bg.includes("Translate voice ON") && bg.includes("separate ON"));
const bl = F.igTrialTranslateLine(bp, false);
ck("burned present line", bl.includes("Show captions OFF") && !bl.includes("Show captions ON") && bl.includes("Translate voice ON"));
const ap = P("trial reel translations on chesi upload cheyu, video lo captions levu");
ck("burned absent plan", ap.burnedCaptions === false && ap.captionsAction === "add");
const ag = F.igTrialTranslateGoal(ap, "video 1");
ck("burned absent goal adds", ag.includes("Captions sticker + Show captions ON") && ag.includes("Translate voice ON") && ag.length <= 1400);
const up = P("trial reel translations on chesi upload cheyu");
ck("burned unknown check-first", up.burnedCaptions === null && up.captionsAction === "check-first");
const ug = F.igTrialTranslateGoal(up, "video 1");
ck("unknown goal conditional", ug.includes("burned captions unnaya chudu") && ug.includes("Show captions OFF") && ug.includes("Show captions ON") && ug.length <= 1400);
ck("rule burned law", SRC.includes("BURNED-CAPTIONS CHECK FIRST") && SRC.includes("double captions"));
ck("phone driver burned law", SRC.includes("FIRST check the video preview for burned-in captions"));

// dec22 caption-carry + executor honesty + reach guidance
const capExact = "3 AI updates you missed this week \u{1F680} Gemini Helium, GPT-Live-1.2, Muse Glimmer 1.5 #AI #AIUpdates #Gemini #ChatGPT #MetaAI";
const cg = F.igTrialTranslateGoal(bp, "video 1", capExact);
ck("goal full caption exact", cg.includes(capExact) && cg.length <= 1400);
ck("goal reach guidance", cg.includes("cover readable hook") && cg.includes("alt text") && cg.includes("fake location/tag"));
ck("executor honesty wiring", SRC.includes("miniExecutorSeen") && SRC.includes("no_mini_executor") && SRC.includes("mini executor inka connect avvaledu"));
ck("executor stamp on step/result", SRC.includes("miniExecutorStamp(env, u.n)"));
ck("caption extract wiring", SRC.includes("caption\\s*(?:exact)?"));
console.log(`igtrialtranslatetest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

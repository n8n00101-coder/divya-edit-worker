// YT/IG chat routing battery (main tests dec19): negated IG/YT
// orders must never start a mini task, corrections keep only the
// positive platform, Julie-video uploads stay on the chatUpload
// API+confirm path (not mini), app-lo/video-lo feature asks and
// reel-laaga video-create orders are not screen tasks, and
// DM/comment/search/subscribe orders reach Julie's mini instead of
// the brain. Extracts the real functions from divya.js.
// Run: node ytigroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
  "const signinRoutePlan = () => []; const captchaFallbackChain = () => [];",
  grab(/function taskSurfaceRoute\(raw\) \{[\s\S]*?\n\}/),
  grab(/function screenTaskOrder\(raw\) \{[\s\S]*?\n\}/),
  src.slice(src.indexOf("function uploadTargets"), src.indexOf("function topicQuery")),
].join("\n");
const { screenTaskOrder, uploadPlan } = new Function(code + "; return { screenTaskOrder, uploadPlan }")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const scr = s => screenTaskOrder(s);
const plan = s => uploadPlan(s.toLowerCase()).targets.join(",");

// Negated orders start nothing (was: mini post task started)
ck("ig post cheyyaku null", scr("instagram lo post cheyyaku") === null);
ck("insta post oddu null", scr("insta lo post oddu") === null);
ck("ig story cheyyoddu null", scr("instagram story cheyyoddu") === null);
ck("ig dm cheyyaku null", scr("instagram dm cheyyaku") === null);
ck("yt search cheyyaku null", scr("youtube lo search cheyyaku") === null);
ck("yt login cheyyaku null", scr("youtube lo login cheyyaku") === null);
ck("dont post ig null", scr("don't post on instagram") === null);

// Positive remainder survives, goal carries no negation
const story = scr("instagram lo post cheyyaku kaani story pettu");
ck("story remainder mini", !!story && story.route === "mini");
ck("story goal clean", !!story && /story/.test(story.goal) && !/cheyyaku|post/.test(story.goal));
const corr = scr("youtube kaadhu instagram lo pettu");
ck("kaadhu correction mini ig", !!corr && corr.route === "mini" && !/youtube/.test(corr.goal));
ck("kaadhu comma mini", !!scr("youtube kaadhu, instagram lo post cheyu"));
ck("ig kaadhu yt upload -> chatUpload", scr("instagram kaadhu youtube lo upload cheyu") === null);

// Julie-video uploads stay chatUpload (confirm/container guards)
ck("upload video ig not mini", scr("upload video 1 to instagram") === null);
ck("video N ig post not mini", scr("video 1 instagram lo post cheyu") === null);
ck("ee video ig post yt vaddu not mini", scr("ee video instagram lo post cheyu youtube lo vaddu") === null);
ck("ig upload word not mini", scr("instagram lo upload cheyu") === null);

// Bare IG posting still Julie mini herself
ck("ig post mini", !!scr("instagram lo post cheyu"));
ck("ig story mini", !!scr("instagram lo story pettu"));
ck("insta reel post mini", !!scr("insta lo reel post cheyu"));
ck("linux insta desktop", (scr("linux lo insta open chesi reel post cheyu") || {}).route === "desktop");

// YT/IG actions reach mini instead of brain
ck("yt search mini", !!scr("youtube lo telugu songs search cheyu"));
ck("yt subscribe mini", !!scr("youtube channel ki subscribe cheyu"));
ck("yt comment mini", !!scr("youtube video ki comment pettu"));
ck("yt delete mini", !!scr("youtube lo video delete cheyu"));
ck("ig dm mini", !!scr("instagram lo vaadiki dm pampu"));
ck("ig dm english mini", !!scr("send a dm on instagram"));
ck("ig comment mini", !!scr("instagram reel ki comment pettu"));

// Questions/status never start a task
ck("yt status null", scr("youtube upload ayindha status cheppu") === null);
ck("subscribers enni null", scr("naa youtube channel subscribers enni") === null);

// App-lo / video-lo / reel-laaga guards
ck("app lo ig feature null", scr("app lo instagram post feature pettu") === null);
ck("video lo yt logo null", scr("video lo youtube logo pettu") === null);
ck("reel laaga video null", scr("instagram reel laaga video cheyu") === null);

// uploadPlan negation: kaadhu / don't / lone negation
ck("plan ig kaadhu yt only", plan("instagram kaadhu youtube lo upload cheyu") === "yt");
ck("plan yt kaadhu ig only", plan("youtube kaadhu, instagram lo post cheyu") === "ig");
ck("plan dont post ig empty", plan("don't post on instagram") === "");
ck("plan lone cheyyaku empty", plan("video 1 upload cheyyaku") === "");
ck("plan yt cheyu ig vaddu", plan("youtube lo upload cheyu instagram vaddu") === "yt");
ck("plan both plain", plan("upload video 1 to youtube and instagram") === "yt,ig");
ck("plan ig only", plan("upload video 1 to instagram") === "ig");

// Mini goal wiring: positive remainder only
ck("goal wiring", src.includes("chatPhoneTaskCreate(env, u.n, scr.goal || raw)"));

// Dec20 loop BQ live: connect order went to brain -> video started
ck("yt+ig connect mini", !!scr("Naaku YouTube mariyu Instagram accounts connect cheyu, nuvve cheyu. Connect maatrame cheyu."));
ck("ig connect mini", !!scr("instagram connect cheyu nuvve cheyu"));
ck("yt disconnect not mini", scr("youtube disconnect cheyu") === null);
ck("yt connect cheyyaku null", scr("youtube connect cheyyaku") === null);
console.log(`ytigroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
process.exit(fail ? 1 : 0);

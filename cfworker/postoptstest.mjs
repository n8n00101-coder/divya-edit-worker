// v135 post options: real normalizers extracted from divya.js.
// Platform transports are NOT exercised here (no real post); API
// payload shapes are asserted against the documented parameters.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const a = SRC.indexOf("// v135 post options"), b = SRC.indexOf("async function doPostYoutube", a);
if (a < 0 || b < 0) { console.log("postoptstest: segment not found"); process.exit(1); }
const F = new Function(SRC.slice(a, b) + "\nreturn { ytPostOpts, igPostOpts };")();
let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
// YouTube defaults preserve prior behaviour (category 22, not kids)
{ const r = F.ytPostOpts({}); ck("yt default category", r.snippet.categoryId === "22"); ck("yt default kids false", r.status.selfDeclaredMadeForKids === false); ck("yt no captions", r.captions === null); }
// YouTube full options
{ const r = F.ytPostOpts({ category: "27", language: "te", madeForKids: true, license: "creativeCommon", embeddable: false, captions: { lang: "te", text: "1\n00:00:00,000 --> 00:00:02,000\nNamaste" }, endScreens: true });
  ck("yt category 27", r.snippet.categoryId === "27"); ck("yt language set", r.snippet.defaultLanguage === "te" && r.snippet.defaultAudioLanguage === "te");
  ck("yt kids true", r.status.selfDeclaredMadeForKids === true); ck("yt license cc", r.status.license === "creativeCommon");
  ck("yt embeddable false", r.status.embeddable === false); ck("yt captions kept", !!r.captions && r.captions.lang === "te");
  ck("yt endscreens named unsupported", r.unsupported.some(u => u.option === "endScreens" && /Studio/.test(u.path))); }
// YouTube bad inputs fall back safely
{ const r = F.ytPostOpts({ category: "abc", language: "xx-yy-zz", captions: { text: "  " } }); ck("yt bad category fallback", r.snippet.categoryId === "22"); ck("yt bad language dropped", !r.snippet.defaultLanguage); ck("yt empty captions dropped", r.captions === null); }
// Instagram defaults: share to feed on, translation requested -> named unsupported (no Graph API parameter)
{ const r = F.igPostOpts({}); ck("ig share default", r.body.share_to_feed === true); ck("ig translation named", r.unsupported.some(u => u.option === "translation" && /Graph API/.test(u.reason))); }
// Instagram full options
{ const r = F.igPostOpts({ coverUrl: "https://x.example/c.jpg", thumbOffsetMs: 1500.9, collaborators: ["a.b", "bad name!"], locationId: "12345", commentsOff: true, trial: true, hideLikes: true, shareToFeed: false });
  ck("ig cover", r.body.cover_url === "https://x.example/c.jpg"); ck("ig thumb offset int", r.body.thumb_offset === 1500);
  ck("ig collaborators sanitized", JSON.stringify(r.body.collaborators) === JSON.stringify(["a.b", "badname"]));
  ck("ig location", r.body.location_id === "12345"); ck("ig commentsOff attempt", r.commentsOff === true);
  ck("ig trial named", r.unsupported.some(u => u.option === "trial" && /200/.test(u.reason)));
  ck("ig hideLikes named", r.unsupported.some(u => u.option === "hideLikes")); ck("ig share off", r.body.share_to_feed === false); }
// Instagram translation explicitly off -> no unsupported noise
{ const r = F.igPostOpts({ translation: false }); ck("ig translation off clean", !r.unsupported.some(u => u.option === "translation")); }
console.log(`postoptstest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

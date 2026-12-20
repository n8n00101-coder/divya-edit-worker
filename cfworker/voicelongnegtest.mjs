// Voice/long-video negation battery (main tests dec19): negated voice
// gender, negated format, negated/combined/Telugu-unit durations must
// not invert the user's correction. Extracts the real functions from
// divya.js (voicetest style). Run: node voicelongnegtest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
  grab(/function negNear\(t, idx, len\) \{[\s\S]*?\n\}/),
  grab(/function firstNonNegated\(t, re\) \{[\s\S]*?\n\}/),
  grab(/function normTe\(text\) \{[\s\S]*?\n\}/),
  grab(/function specLangName[\s\S]*?\n\}/),
  grab(/function parseJobSpec\(text, base = \{\}\) \{[\s\S]*?\n\}/),
  grab(/const specDurationS = t => \{[\s\S]*?\n\};/),
].join("\n");
const { parseJobSpec, specDurationS } = new Function(code + "; return { parseJobSpec, specDurationS }")();
let pass = 0, fail = 0;
const T = (name, got, exp) => { if (got === exp) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, "got", got, "exp", exp); } };
// voice gender: negated first option must not win
T("female vaddu -> male", parseJobSpec("female voice vaddu, male voice kavali").voiceGender, "male");
T("male vaddu -> female", parseJobSpec("male voice vaddu, female voice kavali").voiceGender, "female");
T("aada vaddu -> maga", parseJobSpec("aada voice vaddu maga voice pettu").voiceGender, "male");
T("not female -> male", parseJobSpec("not female voice, male voice use cheyu").voiceGender, "male");
T("plain female", parseJobSpec("female voice kavali").voiceGender, "female");
T("plain male", parseJobSpec("male voice lo cheppu").voiceGender, "male");
T("Priya vaddu Arjun", parseJobSpec("Priya voice vaddu Arjun voice pettu").voiceGender, "male");
T("voice lang correction", parseJobSpec("Telugu voice vaddu English voice kavali").voiceLang, "English");
// format negation
T("9:16 vaddu -> 16:9", parseJobSpec("9:16 vaddu 16:9 lo cheyu, female voice").format, "16:9");
T("16:9 vaddu -> 9:16", parseJobSpec("16:9 vaddu 9:16 reel cheyu female voice").format, "9:16");
T("plain 16:9 long", parseJobSpec("16:9 long video female voice").format, "16:9");
// duration: combined, negated, Telugu unit, corrections
T("10m30s combined", specDurationS("Love topic meedha 10 minutes 30 seconds video cheyu"), 630);
T("10m vaddu 1m", specDurationS("10 minutes vaddu 1 minute chaalu"), 60);
T("1m kaadhu 10m", specDurationS("1 minute kaadhu 10 minutes long video"), 600);
T("10 nimishalu", specDurationS("10 nimishalu video cheyu"), 600);
T("plain 10m", specDurationS("10 minutes Telugu female voice long video"), 600);
T("plain 30s", specDurationS("30 seconds reel"), 30);
T("600s", specDurationS("600 seconds video"), 600);
T("restated correction last wins", specDurationS("5 minutes anukunna, 10 minutes cheyu"), 600);
T("no duration", specDurationS("Love topic video cheyu"), null);
// word-number durations (dec20: JS mirror missed spec_engine word map)
T("padhi nimishalu", specDurationS("prema gurinchi padhi nimishalu Telugu long video"), 600);
T("rendu nimishalu", specDurationS("rendu nimishalu video"), 120);
T("oka nimisham", specDurationS("oka nimisham reel"), 60);
T("ten minutes word", specDurationS("ten minutes love video"), 600);
T("padhihenu nimishalu", specDurationS("padhihenu nimishalu long video"), 900);
T("padhi vaddu aidu", specDurationS("padhi nimishalu vaddu, aidu nimishalu chaalu"), 300);
T("muppai sekandlu", specDurationS("muppai sekandlu reel"), 30);
console.log(`voicelongneg: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);

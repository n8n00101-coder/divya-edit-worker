"""Tab long 16:9 rig: order -> spec/cfg, style through chapter
and top-up briefs, real landscape documentary render over
per-scene footage frames passing Tab gates + frame QC at
1920x1080, hybrid alternation, apostrophe/icon defects."""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tab_video as tv, tab_styles, hark_gates, spec_engine
P=F=0
def check(n,c,x=""):
 global P,F; P,F=P+bool(c),F+(not c); print(("  ok " if c else "  FAIL ")+n,x)
ORDER=("Make a 10 minute 16:9 Tab documentary style long video "
       "about why loneliness hurts like physical pain")
check("order detects documentary", tv.detect_tab_style(ORDER)=="documentary")
cfg=spec_engine.resolve_render_config(spec_engine.extract_spec(ORDER),"long")
check("order cfg 1920x1080 long", (cfg["width"],cfg["height"],cfg["kind"])==(1920,1080,"long"),str(cfg))
import long_video as lv
out={"title":"Loneliness","tab_style":"documentary","chapters":[
 {"title":f"C{i}","brief":"loneliness evidence","minutes":2} for i in range(5)]}
check("every chapter/fix brief carries Tab marker",
 all("TAB_STYLE: documentary" in lv.chapter_brief(out,i) for i in range(5)))
src=open(os.path.join(os.path.dirname(__file__),"long_video.py")).read()
check("top-up brief carries Tab rules", "_tv_ext.script_rules" in src)
rsrc=open(os.path.join(os.path.dirname(__file__),"runner.py")).read()
check("runner stamps before long + taste suppressed",
 "_brief_job, _chat" in rsrc and '"" if _tab_job' in rsrc)
SENTS=["Why doesn\u2019t loneliness feel like physical pain?",
 "In one study, 12,000 adults reported daily loneliness.",
 "Lonely people face 26 percent higher risk of early death.",
 "Your brain reads rejection as a real injury signal.",
 "Small daily contact makes recovery stronger and better.",
 "One honest conversation can restart the healing today."]
hy=tab_styles.build_tab_plan("hybrid",["LONELINESS"],SENTS,24,
 bg_clips=[f"c{i}" for i in range(6)],width=1920,height=1080)
hy["loudness"]={"true_peak_dbtp":-1.5}
hc=hark_gates.tab_checks(hy)
check("hybrid landscape gates", all(c["status"]=="PASS" for c in hc),
 str([(c["rule"],c["detail"]) for c in hc if c["status"]!="PASS"]))
check("hybrid alternates", [b["scene_mode"] for b in hy["beats"]]==["card","scene"]*3)
icons=[b["data"].get("icon") for b in hy["beats"] if b["data"].get("icon")]
check("no consecutive repeated icon", all(a!=b for a,b in zip(icons,icons[1:])),str(icons))
check("apostrophe hook not broken", "DOESN" not in str(hy["beats"][0]["data"].get("text")),str(hy["beats"][0]["data"]))
# Love order traps (Dec 15): bare "Tab long" names no style;
# Divi is refused upfront on main; Tripti Telugu resolves, and
# Telugu-script scenes display Romanized (Latin Tab cards/gates).
check("bare Tab long = no style", tv.detect_tab_style("10 minute Tab long video love") is None)
LOVE=("Make a 10 minute 16:9 Tab documentary style long YouTube "
      "video about love, Telugu video, Tripti voice")
lcfg=spec_engine.resolve_render_config(spec_engine.extract_spec(LOVE),"long")
check("Love Tripti cfg", tv.detect_tab_style(LOVE)=="documentary" and
 (lcfg["width"],lcfg["height"],lcfg["duration_s"],lcfg["lang"],lcfg["voice_id"])==(1920,1080,600.0,"te","tripti"),str(lcfg))
try:
 spec_engine.resolve_render_config(spec_engine.extract_spec(LOVE.replace("Tripti voice","Divi voice-over")),"long")
 check("Love Divi refused upfront", False)
except spec_engine.SpecImpossible as e:
 check("Love Divi refused upfront", "CC-BY-NC" in e.reason)
# "female clean voice" (Ajju's words) is a gender/quality ask, not
# a named voice 'clean' to refuse upfront.
for _o in ("Love gurinchi 10 minutes Telugu long video cheyu, "
           "female clean voice, documentary style",
           "10 minute Telugu documentary style long video about "
           "love, clean female voice",
           "10 minute long video about love, Telugu female clean voice"):
    _c = spec_engine.resolve_render_config(
        spec_engine.extract_spec(_o), "long")
    check("clean female voice parses: " + _o[-32:],
          _c["lang"] == "te" and _c["voice_gender"] == "female"
          and _c["duration_s"] == 600.0, str(_c))
import translit
TE=["ప్రేమ ఎందుకు మనిషిని ఇంతగా మారుస్తుంది?","ప్రేమ మెదడులో బలమైన భావోద్వేగాలను కలిగిస్తుంది.","12,000 మంది ఈ అధ్యయనంలో పాల్గొన్నారు.","నమ్మకం లేకపోతే ప్రేమ నిలబడదు.","చిన్న శ్రద్ధే సంబంధాన్ని బలపరుస్తుంది.","ఒక నిజాయితీ మాట ఈరోజే మార్పు తెస్తుంది."]
tep=tab_styles.build_tab_plan("documentary",["PRAEMA"],
 [translit.transliterate(x,"te") for x in TE],24,
 bg_clips=[f"c{i}" for i in range(6)],width=1920,height=1080)
tep["loudness"]={"true_peak_dbtp":-1.5}
check("Telugu Romanized Tab gates, no THE POINT",
 all(c["status"]=="PASS" for c in hark_gates.tab_checks(tep)) and
 "THE POINT" not in str([b["data"] for b in tep["beats"]]),
 str([b["data"] for b in tep["beats"]]))
tvsrc=open(os.path.join(os.path.dirname(__file__),"tab_video.py")).read()
check("render romanizes Indic display", "_tr.transliterate" in tvsrc and "sentences = [_display" in tvsrc)
from PIL import Image, ImageDraw
wd=tempfile.mkdtemp(prefix="tablong_"); broll={}
cols=[(40,70,120),(120,60,40),(35,100,70),(90,50,120),(130,100,35),(45,90,130)]
for i,c in enumerate(cols):
 d=os.path.join(wd,"broll_frames",f"sc{i}"); os.makedirs(d)
 for n in range(120):
  im=Image.new("RGB",(1920,1080),c); dr=ImageDraw.Draw(im)
  for k in range(8):
   x=(k*260+n*4+i*60)%2000-40
   dr.ellipse([x,120+k*105,x+180,260+k*105],fill=(c[0]+70,c[1]+60,c[2]+50))
  im.save(os.path.join(d,f"f{n+1:05d}.jpg"),quality=80)
 broll[i]={"dir":d,"frames":120}
starts,scenes,t=[],[],0.4
for s in SENTS:
 ws=s.split(); d=0.38*len(ws)+0.45
 scenes.append({"vo":s,"d":d,"source":"","words":[(j*0.38,0.38,w) for j,w in enumerate(ws)]})
 starts.append(t); t+=d
total=t+1.0
subprocess.run(["ffmpeg","-y","-loglevel","error","-f","lavfi","-i",
 f"sine=frequency=180:duration={total:.2f}","-af","volume=0.25",
 "-ar","44100","-ac","1",os.path.join(wd,"voice.wav")],check=True)
p={"title":"WHY LONELINESS HURTS LIKE PAIN","topic":"loneliness","scenes":scenes,"broll":broll}
outp=tv.render_tab_video(p,wd,starts,total,
 "Long video, chapter 1 of 5\nTAB_STYLE: documentary","documentary",
 cfg={"width":1920,"height":1080,"kind":"long"})
qc=json.load(open(os.path.join(wd,"tab_qc.json")))
check("documentary gates+frame QC pass", all(c["status"]=="PASS" for c in qc["checks"]),
 str([(c["rule"],c["detail"]) for c in qc["checks"] if c["status"]!="PASS"]))
check("footage stamped", qc["footage_share"]==1.0 and all(s["has_footage"] for s in p["scenes"]))
pr=json.loads(subprocess.run(["ffprobe","-v","error","-show_entries",
 "stream=width,height,codec_type","-of","json",outp],capture_output=True,text=True).stdout)
v=[s for s in pr["streams"] if s["codec_type"]=="video"][0]
check("1920x1080+audio",(v["width"],v["height"])==(1920,1080) and any(s["codec_type"]=="audio" for s in pr["streams"]))
# Romanized Telugu duration words: "10 nimishalu" / "oka ganta"
# must not drop to duration None on a Love long order.
for _o,_d in (("Love gurinchi 10 nimishalu Telugu long video cheyu, "
               "female clean voice, documentary style",600.0),
              ("1 hour Telugu documentary long video about love "
               "female voice",3600.0),
              ("oka ganta Telugu long video love gurinchi female "
               "voice documentary",3600.0)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"duration word {_o[:24]}", _c["duration_s"]==_d and _c["lang"]=="te",str(_c))
# Adjective/word-number/compound durations: "10 nimishala",
# "pathi nimishalu", "ardha ganta", "30 sekandlu" must parse;
# compound sums, over-ceiling stays honestly impossible.
for _o,_d in (("Love gurinchi 10 nimishala Telugu long video "
               "cheyu female clean voice documentary",600.0),
              ("pathi nimishalu Telugu long video love gurinchi "
               "female voice documentary",600.0),
              ("ardha ganta Telugu long video love gurinchi "
               "female voice documentary",1800.0),
              ("30 sekandlu Telugu short video female voice",30.0),
              ("10 nimishalu 30 seconds Telugu long video love "
               "female voice documentary",630.0)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"duration form {_o[:24]}", _c["duration_s"]==_d,str(_c))
try:
 spec_engine.resolve_render_config(spec_engine.extract_spec(
  "1 hour 30 minutes Telugu long video love female voice "
  "documentary"),"long"); _imp=False
except spec_engine.SpecImpossible:
 _imp=True
check("compound over ceiling impossible",_imp)
# Correction is not compound: negated/replaced duration must not
# sum ("10 kaadhu, 5" = 300s, not 900s); padhi/iruvai word forms.
for _o,_d in (("Love 10 nimishalu kaadhu, 5 nimishalu Telugu long "
               "video female clean voice documentary",300.0),
              ("5 nimishalu kaadhu 10 nimishalu Telugu long video "
               "love female voice documentary",600.0),
              ("padhi nimishalu Telugu long video love female "
               "voice documentary",600.0),
              ("iruvai nimishalu Telugu long video love female "
               "voice documentary",1200.0)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"duration correction {_o[:24]}", _c["duration_s"]==_d,str(_c))
# Teen/English word durations: "padhihenu nimishalu" (15 min) and
# "fifteen minutes" dropped to None; correction with a teen word
# must keep only the replacement, not sum or drop both.
for _o,_d in (("padhihenu nimishalu Telugu long video love "
               "female voice documentary",900.0),
              ("padakondu nimishalu Telugu long video love "
               "female voice documentary",660.0),
              ("pannendu nimishalu Telugu long video love "
               "female voice documentary",720.0),
              ("padhinaalugu nimishalu Telugu long video love "
               "female voice documentary",840.0),
              ("fifteen minutes Telugu long video love female "
               "voice documentary",900.0),
              ("padhihenu nimishalu kaadhu, padhi nimishalu "
               "Telugu long video love female voice "
               "documentary",600.0),
              ("padhi nimishalu kaadhu, padhihenu nimishalu "
               "Telugu long video love female voice "
               "documentary",900.0),
              ("padhihenu sekandlu Telugu long video love "
               "female voice documentary",15.0)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"teen duration {_o[:24]}", _c["duration_s"]==_d,str(_c))
# Language/voice correction is not first-mention-wins: a negated
# mention ("Telugu kaadhu, Hindi lo", "female voice kaadhu, male
# voice") must not render; the replacement must.
for _o,_lang,_g in (
 ("Love Telugu kaadhu, Hindi lo 10 nimishalu long video "
  "female clean voice documentary","hi","female"),
 ("Love Hindi kaadhu, Telugu lo 10 nimishalu long video "
  "female clean voice documentary","te","female"),
 ("Love English kaadhu, Telugu lo 10 nimishalu long video "
  "female voice documentary","te","female"),
 ("Love video Telugu lo, kaadhu Hindi lo 10 nimishalu "
  "female voice documentary","hi","female"),
 ("Love 10 nimishalu Telugu long video, female voice "
  "kaadhu, male voice documentary","te","male"),
 ("Love 10 nimishalu Telugu long video, male kaadhu "
  "female voice documentary","te","female"),
 ("Love 10 nimishalu Hindi voice kaadhu, Telugu female "
  "voice long video documentary","te","female"),
 ("Love 10 nimishalu Telugu voice kaadhu, Hindi voice "
  "long video documentary","hi","male")):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"lang/voice correction {_o[5:29]}",
  _c["lang"]==_lang and _c["voice_gender"]==_g
  and _c["duration_s"]==600.0,str(_c))
# Aspect correction is not first/hardcoded-16:9-wins: a negated
# mention ("16:9 kaadhu, 9:16 lo") must not render; the
# replacement size/orientation must.
for _o,_w,_h in (
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 16:9 kaadhu, 9:16 lo cheyu",1080,1920),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary landscape kaadhu, portrait lo",1080,1920),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 1920x1080 kaadhu, 1080x1920 cheyu",1080,1920),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary portrait kaadhu landscape",1920,1080),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 16:9 lo, kaadhu 9:16 lo cheyu",1080,1920)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"aspect correction {_o[-28:]}",
  _c["width"]==_w and _c["height"]==_h
  and _c["duration_s"]==600.0,str(_c))
# Chapters/colour correction is not first-match-wins: a negated
# mention ("8 chapters kaadhu, 5 chapters", "red colour kaadhu,
# blue colour") must not render; the replacement must.
for _o,_ch,_acc in (
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 8 chapters kaadhu, 5 chapters red colour "
  "kaadhu, blue colour",5,[80,140,255]),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 8 chapters vaddu, 5 chapters chaalu blue "
  "colour kaadhu red colour",5,[230,57,70]),
 ("Love 10 nimishalu Telugu long video female voice "
  "documentary 5 chapters red colour",5,[230,57,70])):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(_o),"long")
 check(f"chapters/colour correction {_o[-30:]}",
  _c["chapters"]==_ch and _c["accent"]==_acc
  and _c["duration_s"]==600.0,str(_c))
# Negated switch/style asks are not orders: "Telugu script
# captions kaadhu" is Romanized (language still Telugu), "sources
# on screen vaddu" hides sources, "no music kaadhu" keeps music,
# "end with logo kaadhu, end with channel name" ends with name.
for _o,_absent,_present in (
 ("Love Telugu script captions kaadhu, Romanized captions",
  ("captions","native script captions"),("language","te")),
 ("sources on screen vaddu, metadata lone unchandi",
  ("sources","show sources"),None),
 ("big captions kaadhu, small captions pettu",
  ("captions","big white captions"),None),
 ("no music kaadhu, music undali, no captions vaddu",
  ("music","music OFF"),None),
 ("only real footage kaadhu, graphics tho cheyu",
  ("footage","only real footage"),None),
 ("end with logo kaadhu, end with channel name",
  ("end_card","logo kaadhu, end with channel name"),
  ("end_card","channel name")),
 ("Telugu script captions, sources on screen, big captions, "
  "no music, only real footage, end with channel name",
  None,("captions","native script captions"))):
 _got={(r["type"],r["value"]) for r in
       spec_engine.extract_deterministic(_o)}
 check(f"negated ask {_o[:32]}",
  (_absent not in _got if _absent else True)
  and (_present in _got if _present else True),str(_got))
# Named voice, voice-first form + correction: "voice: Tejaswi"
# named the voice 'video'; "documentary voice Tejaswi kaadhu,
# Bhavana voice" named it 'documentary', correction swallowed.
for _o,_v in (
 ("Love Telugu long video voice: Tejaswi documentary","tejaswi"),
 ("Love 10 nimishalu Telugu long video documentary voice "
  "Tejaswi kaadhu, Bhavana voice","bhavana"),
 ("Love Telugu long video voice kaadhu, Bhavana voice","bhavana"),
 ("Love Telugu long video Bhavana voice documentary","bhavana"),
 ("Love Telugu long video documentary female voice","female")):
 _got={r["value"] for r in spec_engine.extract_deterministic(_o)
       if r["type"]=="voice"}
 check(f"named voice {_o[:34]}",_got=={_v},str(_got))
# Romanized Telugu switch-off asks: "music vaddu" / "captions
# pettaku" / "zoom oddu" were silently dropped; only English
# "no music" parsed. Correction "music vaddu kaadhu" keeps music.
for _o,_present,_absent in (
 ("Love 10 nimishalu Telugu long video music vaddu",
  ("music","music OFF"),None),
 ("captions pettaku, Telugu female voice",
  ("captions","captions OFF"),None),
 ("zoom vaddu, graphics oddu, sfx em pettaku",
  ("exclude","no zoom"),None),
 ("music vaddu kaadhu, music undali",
  None,("music","music OFF")),
 ("captions vaddu kaadhu, captions undali",
  None,("captions","captions OFF")),
 ("no music, music undali kaadhu music vaddu",
  ("music","music OFF"),None),
 # Telugu removal verbs: teeseyyi/aapeyyi/aapu/remove cheyyi
 # were silently dropped; teeseyyaku (don't remove) and the
 # kaadhu correction must keep the switch on.
 ("Love 10 nimishalu Telugu long video music teeseyyi",
  ("music","music OFF"),None),
 ("captions aapeyyi, Telugu female voice",
  ("captions","captions OFF"),None),
 ("zoom aapu, sfx teeseyyandi, graphics remove cheyyi",
  ("exclude","no zoom"),None),
 ("music teeseyyaku, music undali",
  None,("music","music OFF")),
 ("music teeseyyi kaadhu, music undali",
  None,("music","music OFF")),
 # Code-mix / explicit OFF forms: off cheyyi, turn off,
 # disable, short teesey/aapey, teesi veyyi were dropped.
 ("Love 10 nimishalu Telugu long video music off cheyyi",
  ("music","music OFF"),None),
 ("captions off cheyyandi, Telugu female voice",
  ("captions","captions OFF"),None),
 ("zoom disable cheyyi, sfx teesi veyyi",
  ("exclude","no zoom"),None),
 ("turn off music, disable captions",
  ("music","music OFF"),None),
 ("music teesey, captions aapey",
  ("captions","captions OFF"),None),
 ("music off kaadhu, music undali",
  None,("music","music OFF")),
 # Explicit ON asks were dropped, earlier OFF stayed wrongly:
 # last live order wins, don't-add stays OFF.
 ("no music, music pettandi",
  ("music","music ON"),("music","music OFF")),
 ("music vaddu, tarvatha music undali",
  ("music","music ON"),("music","music OFF")),
 ("turn on music, enable captions, sfx veyyi",
  ("captions","captions ON"),None),
 ("don't add music",
  ("music","music OFF"),("music","music ON")),
 ("music undali kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON")),
 ("no zoom, zoom undali",
  ("zoom","zoom ON"),("exclude","no zoom")),
 # kavali/pettu/veyyali ON, lekunda/vaddhu OFF were dropped:
 # "no music, music kavali" stayed OFF.
 ("no music, music kavali",
  ("music","music ON"),("music","music OFF")),
 ("captions pettu, sfx veyyali",
  ("captions","captions ON"),None),
 ("music lekunda cheyu, captions vaddhu",
  ("music","music OFF"),None),
 ("music kavali kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON")),
 ("zoom kavali, graphics ravali",
  ("zoom","zoom ON"),None),
 ("music aapeyaku, music undali",
  ("music","music ON"),("music","music OFF")),
 # kanipinchali/vinipinchali/cheyyi ON, kanipinchakudadhu/
 # cheyyaku/aagali OFF were dropped:
 # "no music, music vinipinchali" stayed OFF.
 ("no music, music vinipinchali",
  ("music","music ON"),("music","music OFF")),
 ("captions kanipinchali, zoom cheyyi",
  ("captions","captions ON"),None),
 ("captions kanipinchakudadhu, zoom cheyyaku",
  ("captions","captions OFF"),None),
 ("music vinipinchakudadhu, music aagali",
  ("music","music OFF"),("music","music ON")),
 ("music vinipinchali kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON")),
 ("music off cheyyi",
  ("music","music OFF"),("music","music ON")),
 # undakudadhu/raakudadhu/choopinchali/start-cheyyi forms
 # were dropped: "no music, music start cheyyi" stayed OFF.
 ("no music, music start cheyyi",
  ("music","music ON"),("music","music OFF")),
 ("captions choopinchali, zoom choopinchu",
  ("captions","captions ON"),None),
 ("music undakudadhu, captions raakudadhu",
  ("music","music OFF"),("music","music ON")),
 ("zoom choopinchaku, music aagipovali",
  ("music","music OFF"),("music","music ON")),
 ("captions choopinchali kaadhu, captions vaddu",
  ("captions","captions OFF"),("captions","captions ON")),
 ("music play cheyyi, music veyyoddu kaadhu",
  ("music","music ON"),("music","music OFF")),
 # play/add/start-cheyyaku OFF, malli/tappakunda/assalu
 # intensifier forms were dropped:
 # "no music, music malli pettu" stayed OFF.
 ("no music, music malli pettu",
  ("music","music ON"),("music","music OFF")),
 ("music play cheyyaku, captions add cheyyaku",
  ("music","music OFF"),("music","music ON")),
 ("zoom start cheyyaku, music assalu vaddu",
  ("music","music OFF"),("music","music ON")),
 ("music tappakunda undali, captions malli choopinchu",
  ("music","music ON"),("music","music OFF")),
 ("music malli pettu kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON")),
 ("music play cheyyaku kaadhu, music play cheyyi",
  ("music","music ON"),("music","music OFF")),
 # continue/play-avvali/kanipisthu-undali/aapaku (don't stop
 # = ON) forms were dropped: "no music, music continue
 # cheyyi" stayed OFF.
 ("no music, music continue cheyyi",
  ("music","music ON"),("music","music OFF")),
 ("music play avvali, captions kanipisthu undali",
  ("music","music ON"),("music","music OFF")),
 ("music aapaku, captions aapakandi",
  ("music","music ON"),("music","music OFF")),
 ("no music, music vastune undali",
  ("music","music ON"),("music","music OFF")),
 ("music continue cheyyaku, captions play avvakudadhu",
  ("music","music OFF"),("music","music ON")),
 ("music continue cheyyi kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON")),
 # aagakudadhu/aagakunda-undali/nadusthu-undali (must not
 # stop / keep running = ON) forms were dropped:
 # "no music, music aagakudadhu" stayed OFF.
 ("no music, music aagakudadhu",
  ("music","music ON"),("music","music OFF")),
 ("music aagakunda undali, captions aagipokudadhu",
  ("music","music ON"),("music","music OFF")),
 ("music nadusthu undali, captions nadavali",
  ("music","music ON"),("music","music OFF")),
 ("no music, music nadustune undali",
  ("music","music ON"),("music","music OFF")),
 ("music aagipokunda undali",
  ("music","music ON"),("music","music OFF")),
 ("music aagakudadhu kaadhu, music vaddu",
  ("music","music OFF"),("music","music ON"))):
 _got={(r["type"],r["value"]) for r in
       spec_engine.extract_deterministic(_o)}
 check(f"telugu switch-off {_o[:30]}",
  (_present in _got if _present else True)
  and (_absent not in _got if _absent else True),str(_got))
# voice speed (Ajju standing 1.07): "voice speed 1.07" was a
# voice NAMED 'speed' refused upfront; "speed 1.07x" dropped.
for _o,_sp,_dir in (
 ("Love gurinchi 10 nimishalu Telugu long video, female voice, "
  "voice speed 1.07x",1.07,None),
 ("Love 10 nimishalu Telugu long video, voice speed 1.07",
  1.07,None),
 ("10 minute Telugu long video about love, speed 1.07x",
  1.07,None),
 ("10 nimishalu Telugu video, voice speed konchem penchu, "
  "1.07 speed lo",1.07,None),
 ("10 nimishalu Telugu video, speed 1.07 kaadhu, speed 1.05",
  1.05,None),
 ("10 nimishalu Telugu video, speed 1.05, kaadhu speed 1.07 "
  "cheyu",1.07,None),
 ("10 nimishalu Telugu video, voice speed penchu",None,"faster"),
 ("10 nimishalu Telugu video, voice speed tagginchu",
  None,"slower"),
 ("10 nimishalu Telugu video, voice fast ga, female voice",
  None,"faster"),
 ("10 nimishalu Telugu video, 2x zoom cheyu",None,None)):
 _c=spec_engine.resolve_render_config(
  spec_engine.extract_spec(_o),"long")
 check(f"voice speed {_o[-34:]}",
  _c["speed"]==_sp and _c["speed_direction"]==_dir,str(_c))
# ", kaadhu Y" replacement when X ends at the comma dropped
# BOTH mentions (chapters/colour/aspect/voice/speed).
for _o,_t,_v in (
 ("5 chapters, kaadhu 10 chapters","chapters","10"),
 ("red colour, kaadhu blue colour","colour","blue accent"),
 ("16:9, kaadhu 9:16","aspect_ratio","9:16"),
 ("female voice, kaadhu male voice","voice","male")):
 _got={(r["type"],r["value"]) for r in
       spec_engine.extract_deterministic(_o)}
 check(f"comma-kaadhu replacement {_o[:28]}",
  (_t,_v) in _got,str(_got))
# Telugu/English number-WORD chapters were silently dropped:
# "aidu chapters" parsed no chapters at all, and a corrected
# "5 chapters kaadhu aidu chapters" lost both mentions.
for _o,_ch in (
 ("aidu chapters",5),("padhi chapters",10),
 ("iruvai chapters",20),("pathi chapters",10),
 ("muppai chapters",30),("padhihenu chapters",15),
 ("five chapters",5),("aidu chapter",5),("chapters aidu",5),
 ("aidu chapters kaadhu, padhi chapters",10),
 ("5 chapters kaadhu aidu chapters",5),
 ("aidu chapters, kaadhu padhi chapters",10)):
 _c=spec_engine.resolve_render_config(spec_engine.extract_spec(
  "Love 10 nimishalu Telugu long video documentary "+_o),"long")
 check(f"word chapters {_o}",_c["chapters"]==_ch
  and _c["duration_s"]==600.0,str(_c))
# Half-after-unit + tens/hundreds durations dropped/misread:
# "ganta ardham" None, "oka ganta ardham" 3600, "nalabai
# nimishalu"/"forty minutes"/"nooru nimishalu" None.
for _o,_s in (
 ("ganta ardham video",5400),("oka ganta ardham video",5400),
 ("one and half hours video",5400),
 ("one and a half hours video",5400),
 ("half hour video",1800),("nalabai nimishalu",2400),
 ("forty minutes",2400),("nooru nimishalu",6000),
 ("vanda nimishalu",6000),("yaabai nimishalu",3000),
 ("ganta ardham kaadhu, rendu gantalu",7200)):
 _d=spec_engine.spec_duration_s(
  spec_engine.extract_deterministic(_o))
 check(f"half/tens duration {_o}",_d==_s,str(_d))
# Number>1 half + pavu/mupavu: "rendu gantalu ardham" 5400
# (rendu lost), "2 hours and a half" 7200, "pavu ganta"/
# "ganta mupavu"/"quarter hour" None.
for _o,_s in (
 ("rendu gantalu ardham video",9000),
 ("moodu gantalu ardham video",12600),
 ("2 hours and a half video",9000),
 ("rendu nimishalu ardham video",150),
 ("pavu ganta video",900),("mupavu ganta video",2700),
 ("ganta pavu video",4500),("ganta mupavu video",6300),
 ("quarter hour video",900),
 ("rendu gantalu ardham kaadhu, pavu ganta",900)):
 _d=spec_engine.spec_duration_s(
  spec_engine.extract_deterministic(_o))
 check(f"pavu/half duration {_o}",_d==_s,str(_d))
print("workdir",wd,"contact",qc.get("contact_sheet"))
print(f"{P} pass, {F} fail"); sys.exit(1 if F else 0)

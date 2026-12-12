import pathlib, subprocess, re, sys
r=pathlib.Path(__file__).parent
js=(r/'app.js').read_text(); css=(r/'app.css').read_text(); html=(r/'index.html').read_text(); sw=(r/'sw.js').read_text()
checks=[]
def c(n,x): checks.append((n,bool(x)))
c('intro meet not slice','preserveAspectRatio="xMidYMid meet"' in html and 'slice"' not in html.split('intro-scene')[1][:200])
c('profile wrap','#s-profile .row .r{flex:1 1 auto;min-width:0;white-space:normal' in css)
c('prof head shrink','.prof-head>div{min-width:0' in css)
c('img fallback',html.count("onerror=\"this.onerror=null;this.src='icon-192.png'\"")==3)
c('mascots exist',(r/'mascot.webp').stat().st_size>0 and (r/'mascot-live.webp').stat().st_size>0)
c('sw mascots','mascot-live.webp' in sw)
c('webp bundle type','".webp": "image/webp"' in (r/'build_app_worker.py').read_text())
c('version sync','julie-v217' in js and 'julie-v217' in sw)
fn=re.search(r'function fmtTok.*\nconst tokN.*',js).group(0)
out=subprocess.check_output(['node','-e',fn+'\nconsole.log([fmtTok(500000),fmtTok(2200000),fmtTok(100002200000),fmtTok(tokN("10000")+tokN("2200000")),fmtTok(-5),fmtTok("x")].join(","))'],text=True).strip()
c('fmtTok '+out,out=='0.5M,2.2M,100B,2.21M,0,0')
for n,x in checks: print(('PASS' if x else 'FAIL'),n)
sys.exit(0 if all(x for _,x in checks) else 1)

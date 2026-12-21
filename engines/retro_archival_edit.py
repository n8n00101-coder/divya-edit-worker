#!/usr/bin/env python3
"""retro_archival_edit.py v3 — HYBRID photographic-cutout MOTION-GRAPHICS retro-archival history reel renderer.

Reverse-engineered technique of 1950s archival motion-design history reels.
v2 (after reviewer correction "still images kaadhu, motion graphics"): NO still
plates, NO push-in on a photo. Every scene is built from separately animated
coded layers — parallax starfields, a cratered Moon with rotating surface,
a coded rocket with flickering flame + smoke particles, illustrated 1950s
scientist/officer figures (bobbing, pointing arms), a lunar chart that draws
itself (orbit rings, trajectory, dropping pins, red string), particle flash
explosion with shockwave rings, spinning trefoil badge with rotating rays,
newspaper pages that flip/stack with typewriter headlines and a hand-drawn
red circle, kinetic typography (letter stagger, word slam, highlight sweep),
animated transitions (whip / paper-tear / flash / match-zoom), and a living
grade: drifting halftone, animated grain + film scratches, vignette, warm tint.
Output is the MAIN EDIT full-screen only (1080x1920) — no dashboard/UI framing.
All artwork is original coded illustration; no plates or paid assets needed.

Usage:
    python3 scripts/retro_archival_edit.py <config.json> <output.mp4> [--no-voice]
    python3 scripts/retro_archival_edit.py <config.json> <output.mp4> --stills <dir>
    python3 scripts/retro_archival_edit.py <config.json> x --sheet <times,csv> <out.jpg>

Config: see examples/example-config.json. Scene types:
  hook       starfield parallax + rising Moon + launching rocket + billboard card
  planning   self-drawing lunar chart, figures, year counter, type slam, stamp
  flash      Earth->Moon rocket arc, particle explosion, shockwaves, kinetic type
  power      spinning trefoil + rotating rays + word-by-word kinetic type
  newspaper  flipping/stacking pages, typewriter headlines, red circle draw-on
  strangest  whip-in, letter-by-letter question type, silhouette parallax
  finale     staggered hero figures, pulsing Moon, billboard letter-pop finale
Any scene: lines [{text,color,size}], stamp, transition (whip|paper|flash|zoom),
dur (seconds; voice line duration wins when voice is on), voice (TTS text).
Audio: config audio_file reuses a finished track; otherwise free Google TTS
voice + synthesized music/SFX (boom/stamp/whoosh/ticks/pop), amix normalize=0.
Requirements: python3, Pillow, numpy, ffmpeg/ffprobe. No paid APIs or keys.
"""
import json, math, os, random, subprocess, sys, tempfile, urllib.parse, urllib.request, wave
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
random.seed(11); np.random.seed(11)
CREAM=(246,232,202); PAPER=(233,216,182); BROWN=(107,45,31); DBROWN=(62,32,20)
RED=(205,52,28); YELLOW=(247,178,44); INK=(30,20,14); NAVY=(17,24,44)
TEAL=(44,96,102); COAT=(219,209,190); SUIT=(46,54,68); GREY=(150,148,140)
COLORS={"cream":CREAM,"brown":BROWN,"red":RED,"yellow":YELLOW,"ink":INK,"teal":TEAL}

FONT_DIRS=["/usr/share/fonts/truetype/noto/","/usr/share/fonts/truetype/dejavu/","/usr/share/fonts/"]
def find_font(names):
    for n in names:
        for d in FONT_DIRS:
            p=os.path.join(d,n)
            if os.path.exists(p): return p
    raise SystemExit("font not found: "+str(names))
F_COND=find_font(["NotoSansDisplay-ExtraCondensedBlack.ttf","NotoSans-ExtraCondensedBlack.ttf","DejaVuSans-Bold.ttf"])
F_SERIF=find_font(["NotoSerifDisplay-Black.ttf","NotoSerif-Bold.ttf","DejaVuSerif-Bold.ttf"])
F_SERIF_I=find_font(["NotoSerif-BoldItalic.ttf","DejaVuSerif-BoldItalic.ttf"])
F_SANS=find_font(["NotoSans-Bold.ttf","DejaVuSans-Bold.ttf"])
_fc={}
def font(path,s):
    s=int(s); k=(path,s)
    if k not in _fc: _fc[k]=ImageFont.truetype(path,s)
    return _fc[k]
def cond(s): return font(F_COND,s)
def serif(s): return font(F_SERIF,s)
def serif_i(s): return font(F_SERIF_I,s)
def sans(s): return font(F_SANS,s)

def clamp01(x): return max(0.0,min(1.0,x))
def lerp(a,b,t): return a+(b-a)*t
def seg(t,a,b): return clamp01((t-a)/max(b-a,1e-6))
def ease(t): t=clamp01(t); return 1-(1-t)**3
def ease_io(t): t=clamp01(t); return t*t*(3-2*t)
def spring(t):
    t=clamp01(t)
    if t<=0: return 0.0
    if t>=1: return 1.0
    return 1-2.4*math.exp(-5.2*t)*math.cos(7.5*t)
def back_out(t,s=1.9):
    t=clamp01(t); return 1+(s+1)*(t-1)**3+s*(t-1)**2
def shake(t,amp=14,dur=0.45):
    if t<0 or t>dur: return (0,0)
    d=amp*(1-t/dur)
    return (d*math.sin(t*90), d*0.7*math.cos(t*77))

# ------------------------------------------------------------- compositing
def paste(fr,el,cx,cy,scale=1.0,angle=0.0,alpha=1.0):
    if alpha<=0.01 or scale<=0.01: return fr
    if scale!=1.0:
        el=el.resize((max(1,int(el.width*scale)),max(1,int(el.height*scale))),Image.BILINEAR)
    if alpha<0.999:
        a=el.split()[3].point(lambda v:int(v*alpha)); el=el.copy(); el.putalpha(a)
    if angle:
        el=el.rotate(angle,expand=True,resample=Image.BILINEAR)
    fr.alpha_composite(el,(int(cx-el.width/2),int(cy-el.height/2)))
    return fr

def text_w(text,f,tracking=0):
    d=ImageDraw.Draw(Image.new("RGB",(8,8)))
    return sum(d.textlength(c,font=f)+tracking for c in text)-tracking
def fit_size(text,max_w,start,tracking=2):
    s=start
    while s>24 and text_w(text,cond(s),tracking)>max_w: s-=6
    return s
_tcache={}
def text_layer(text,size,color,tracking=2,shadow=(20,10,6,200),pad=26):
    k=(text,int(size),color,tracking,shadow)
    if k in _tcache: return _tcache[k]
    f=cond(size); w=int(text_w(text,f,tracking))+pad*2; h=int(size*1.28)+pad*2
    im=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(im)
    x=pad; y=pad-size*0.06
    for c in text:
        if shadow: d.text((x+6,y+7),c,font=f,fill=shadow)
        d.text((x,y),c,font=f,fill=color+(255,))
        x+=d.textlength(c,font=f)+tracking
    _tcache[k]=im; return im

def gradient_bg(top,bottom,glow=None,glow_xy=(0.5,0.32),glow_r=0.75):
    yy=np.linspace(0,1,H,dtype=np.float32)[:,None]
    arr=np.zeros((H,W,3),dtype=np.float32)
    for i in range(3): arr[:,:,i]=top[i]*(1-yy)+bottom[i]*yy
    if glow:
        y,x=np.mgrid[0:H,0:W].astype(np.float32)
        dist=np.sqrt(((x/W-glow_xy[0])*1.15)**2+((y/H-glow_xy[1]))**2)/glow_r
        g=np.clip(1-dist,0,1)**2
        for i in range(3): arr[:,:,i]+= (glow[i]-arr[:,:,i])*g*0.55
    return Image.fromarray(np.clip(arr,0,255).astype(np.uint8)).convert("RGBA")
BG_SPACE=gradient_bg((13,18,38),(38,20,16),(120,52,30),(0.72,0.2),0.85)
BG_ROOM=gradient_bg((52,34,22),(26,16,11),(150,96,44),(0.5,0.3),0.8)
BG_DARK=gradient_bg((20,16,26),(34,18,14),(130,60,34),(0.5,0.36),0.8)

_rng=random.Random(42)
STARS=[[( _rng.uniform(0,W),_rng.uniform(0,H),_rng.uniform(1,2.6),_rng.uniform(0,6.28)) for _ in range(90)],
       [( _rng.uniform(0,W),_rng.uniform(0,H),_rng.uniform(1.6,3.6),_rng.uniform(0,6.28)) for _ in range(60)],
       [( _rng.uniform(0,W),_rng.uniform(0,H),_rng.uniform(2.6,5),_rng.uniform(0,6.28)) for _ in range(34)]]
def draw_stars(fr,t,camx=0,camy=0):
    d=ImageDraw.Draw(fr)
    for depth,layer in enumerate(STARS):
        par=(depth+1)*0.35; drift=t*(3+depth*5)
        for (x,y,r,ph) in layer:
            xx=(x-camx*par-drift)%W; yy=(y-camy*par)%H
            tw=0.45+0.55*abs(math.sin(t*1.7+ph))
            c=int(150+105*tw); rr=r*(0.8+0.35*tw)
            d.ellipse([xx-rr,yy-rr,xx+rr,yy+rr],fill=(c,int(c*0.94),int(c*0.8),255))
            if depth==2 and tw>0.86:
                d.line([xx-rr*3.2,yy,xx+rr*3.2,yy],fill=(255,240,205,140),width=2)
                d.line([xx,yy-rr*3.2,xx,yy+rr*3.2],fill=(255,240,205,140),width=2)

# ------------------------------------------------------------- moon / glow
def _moon_base(r=460):
    s=r*2; y,x=np.mgrid[0:s,0:s].astype(np.float32)
    dist=np.sqrt((x-r)**2+(y-r)**2)/r
    light=np.clip(1.18-0.85*((x-r)/r*0.55+(y-r)/r*0.45+0.55),0.32,1.15)
    arr=np.zeros((s,s,4),dtype=np.float32)
    base=np.array([226,214,192],dtype=np.float32)
    for i in range(3): arr[:,:,i]=base[i]*light
    arr[:,:,3]=np.where(dist<=1,255,0)
    rng=np.random.default_rng(7)
    for _ in range(26):
        cx,cy=rng.uniform(0.18,0.82,2)*s; rad=rng.uniform(0.05,0.17)*s
        dd=np.sqrt((x-cx)**2+(y-cy)**2)/rad
        m=np.clip(1-dd,0,1)**1.5*0.30*(dist<=1)
        for i in range(3): arr[:,:,i]*=(1-m)
    im=Image.fromarray(np.clip(arr,0,255).astype(np.uint8))
    return im.filter(ImageFilter.GaussianBlur(1.2))
MOON=_moon_base(); MOON_R=460
_rng2=random.Random(9)
CRATERS=[(_rng2.uniform(-0.78,0.78),_rng2.uniform(-0.78,0.78),_rng2.uniform(0.035,0.11)) for _ in range(30)]
CRATERS=[c for c in CRATERS if c[0]**2+c[1]**2<0.72]
def moon_layer(rot=0.0):
    im=MOON.copy(); d=ImageDraw.Draw(im)
    for (cx,cy,cr) in CRATERS:
        a=math.atan2(cy,cx)+rot; rad=math.hypot(cx,cy)
        x=MOON_R+math.cos(a)*rad*MOON_R; y=MOON_R+math.sin(a)*rad*MOON_R; r=cr*MOON_R
        d.ellipse([x-r,y-r*0.86,x+r,y+r*0.86],fill=(168,156,134,190))
        d.arc([x-r,y-r*0.86,x+r,y+r*0.86],start=200,end=340,fill=(250,242,220,220),width=max(2,int(r*0.14)))
        d.arc([x-r,y-r*0.86,x+r,y+r*0.86],start=20,end=160,fill=(120,108,88,200),width=max(2,int(r*0.12)))
    return im
def glow_layer(size=820,color=(255,214,150)):
    y,x=np.mgrid[0:size,0:size].astype(np.float32)
    dist=np.sqrt((x-size/2)**2+(y-size/2)**2)/(size/2)
    a=(np.clip(1-dist,0,1)**2.1*200).astype(np.uint8)
    im=Image.new("RGBA",(size,size),color+(0,)); im.putalpha(Image.fromarray(a)); return im
GLOW=glow_layer(); GLOW_RED=glow_layer(820,(255,120,70))
def draw_moon(fr,cx,cy,r,t,rot_speed=0.02,glow=0.8):
    pulse=1+0.05*math.sin(t*2.1)
    paste(fr,GLOW,cx,cy,scale=(r*3.1/820)*pulse,alpha=glow)
    paste(fr,moon_layer(rot=t*rot_speed),cx,cy,scale=r/MOON_R)

# ------------------------------------------------------------- trefoil / rocket / figures
def draw_trefoil(d,cx,cy,r,color):
    d.ellipse([cx-r*0.16,cy-r*0.16,cx+r*0.16,cy+r*0.16],fill=color+(255,))
    for k in range(3):
        a0=-90+k*120-30
        d.pieslice([cx-r,cy-r,cx+r,cy+r],start=a0,end=a0+60,fill=color+(255,))
def trefoil_badge(size=300):
    im=Image.new("RGBA",(size,size),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.ellipse([6,6,size-6,size-6],fill=YELLOW+(255,),outline=INK+(255,),width=10)
    draw_trefoil(d,size/2,size/2,size*0.34,INK)
    return im
BADGE=trefoil_badge()

def rocket_layer(flame=1.0,seed=0):
    w,h=380,680; im=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(im)
    cx=w//2; rng=random.Random(seed)
    fl=(150+70*flame)*(0.85+0.3*rng.random())
    for (wid,col,lf) in [(86,(247,140,40),1.0),(58,(247,178,44),0.78),(32,(255,236,180),0.52)]:
        L=fl*lf; sway=rng.uniform(-9,9)
        d.polygon([(cx-wid,470),(cx+wid,470),(cx+sway,470+L)],fill=col+(255,))
        d.ellipse([cx-wid,470-wid*0.5,cx+wid,470+wid*0.5],fill=col+(255,))
    d.polygon([(cx-58,330),(cx-150,500),(cx-52,500)],fill=RED+(255,))
    d.polygon([(cx+58,330),(cx+150,500),(cx+52,500)],fill=RED+(255,))
    d.polygon([(cx-58,330),(cx-150,500),(cx-100,500),(cx-58,410)],fill=(160,36,20,255))
    d.rounded_rectangle([cx-72,120,cx+72,500],radius=70,fill=CREAM+(255,))
    d.pieslice([cx-72,48,cx+72,252],start=180,end=360,fill=RED+(255,))
    d.rectangle([cx-72,150,cx+72,196],fill=RED+(255,))
    d.rectangle([cx-72,430,cx+72,472],fill=BROWN+(255,))
    d.rounded_rectangle([cx+28,120,cx+72,500],radius=40,fill=(190,168,138,120))
    d.ellipse([cx-40,238,cx+40,318],fill=TEAL+(255,),outline=INK+(255,),width=8)
    d.ellipse([cx-24,252,cx+2,282],fill=(190,230,228,255))
    for yy in range(210,430,44):
        d.ellipse([cx-62,yy,cx-50,yy+12],fill=BROWN+(255,))
        d.ellipse([cx+50,yy,cx+62,yy+12],fill=BROWN+(255,))
    draw_trefoil(d,cx,392,30,RED)
    return im

def figure_layer(coat=COAT,skin=(232,184,150),hat=None,hair=(90,70,55),tie=RED,
                 arm_r=None,arm_l=None,glasses=True,silhouette=False):
    """Flat retro-poster 1950s scientist/officer. Canvas 460x920, feet at y=900."""
    w,h=460,920; im=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(im)
    if silhouette:
        coat=skin=hair=tie=(24,18,16); glasses=False
    trousers=SUIT if not silhouette else (24,18,16)
    d.polygon([(168,590),(222,590),(216,884),(158,884)],fill=trousers+(255,))
    d.polygon([(238,590),(292,590),(302,884),(244,884)],fill=tuple(max(0,c-14) for c in trousers)+(255,))
    d.ellipse([138,872,226,906],fill=INK+(255,)); d.ellipse([236,872,324,906],fill=INK+(255,))
    sh_l=(128,330); hand_l=arm_l or (92,600)
    d.line([sh_l,hand_l],fill=tuple(max(0,c-18) for c in coat)+(255,),width=56)
    d.ellipse([hand_l[0]-26,hand_l[1]-26,hand_l[0]+26,hand_l[1]+26],fill=skin+(255,))
    d.polygon([(118,306),(342,306),(366,660),(316,676),(230,470),(144,676),(94,660)],fill=coat+(255,))
    d.polygon([(118,306),(196,306),(230,470),(144,676),(94,660)],fill=tuple(max(0,c-22) for c in coat)+(255,))
    d.polygon([(196,306),(264,306),(230,470)],fill=SUIT+(255,) if not silhouette else (24,18,16,255))
    d.polygon([(206,306),(254,306),(230,392)],fill=(250,246,236,255) if not silhouette else (24,18,16,255))
    if not silhouette:
        d.polygon([(222,322),(238,322),(234,420),(230,442),(226,420)],fill=tie+(255,))
        for yy in (500,556,612):
            d.ellipse([222,yy,238,yy+16],fill=BROWN+(255,))
        d.rectangle([292,470,336,512],outline=BROWN+(255,),width=5)
        d.line([(300,470),(312,442)],fill=RED+(255,),width=7)
    sh_r=(332,330); hand_r=arm_r or (368,600)
    d.line([sh_r,hand_r],fill=coat+(255,),width=56)
    d.ellipse([hand_r[0]-26,hand_r[1]-26,hand_r[0]+26,hand_r[1]+26],fill=skin+(255,))
    d.rectangle([206,252,254,316],fill=tuple(max(0,c-24) for c in skin)+(255,))
    d.ellipse([146,84,314,286],fill=skin+(255,))
    d.ellipse([136,176,162,222],fill=skin+(255,)); d.ellipse([298,176,324,222],fill=skin+(255,))
    if hat=="cap" and not silhouette:
        d.polygon([(142,128),(318,128),(292,52),(168,52)],fill=SUIT+(255,))
        d.ellipse([126,116,334,152],fill=INK+(255,))
        d.ellipse([216,74,244,102],fill=YELLOW+(255,))
        d.rectangle([142,104,318,128],fill=RED+(255,))
    else:
        d.pieslice([142,66,318,216],start=180,end=360,fill=hair+(255,))
        d.rectangle([142,128,158,196],fill=hair+(255,)); d.rectangle([302,128,318,196],fill=hair+(255,))
    if not silhouette:
        d.line([(176,168),(214,162)],fill=INK+(255,),width=8)
        d.line([(246,162),(284,168)],fill=INK+(255,),width=8)
        if glasses:
            d.ellipse([168,166,222,220],outline=INK+(255,),width=7)
            d.ellipse([238,166,292,220],outline=INK+(255,),width=7)
            d.line([(222,186),(238,186)],fill=INK+(255,),width=7)
            d.ellipse([188,186,202,200],fill=INK+(255,)); d.ellipse([258,186,272,200],fill=INK+(255,))
        else:
            d.ellipse([188,184,204,200],fill=INK+(255,)); d.ellipse([256,184,272,200],fill=INK+(255,))
        d.line([(230,196),(222,228),(238,232)],fill=tuple(max(0,c-70) for c in skin)+(255,),width=6)
        d.line([(204,254),(256,254)],fill=(120,64,48,255),width=7)
    return im
FIG_VARIANTS=[
    dict(coat=COAT,skin=(232,184,150),hair=(150,146,138),tie=RED),
    dict(coat=(96,104,84),skin=(214,164,128),hat="cap",tie=BROWN,glasses=False),
    dict(coat=(206,196,176),skin=(198,146,110),hair=(52,40,32),tie=TEAL),
    dict(coat=(70,78,96),skin=(226,176,140),hat="cap",tie=RED,glasses=False),
    dict(coat=COAT,skin=(240,196,162),hair=(110,84,60),tie=BROWN),
]
_figcache={}
def figure(i,arm_r=None,silhouette=False):
    k=(i,arm_r,silhouette)
    if k not in _figcache:
        _figcache[k]=figure_layer(arm_r=arm_r,silhouette=silhouette,**FIG_VARIANTS[i%len(FIG_VARIANTS)])
    return _figcache[k]

# ------------------------------------------------------------- typography elements
_cardcache={}
def billboard(fr,lines,cx,cy,t,t0=0.15,card_w=940,letter_pop=False):
    """Yellow rounded card springs in; lines stagger; optional per-letter pop."""
    sizes=[]; total_h=0
    for ln in lines:
        s=fit_size(ln["text"],card_w-130,ln.get("size",160)); sizes.append(s); total_h+=int(s*1.06)
    card_h=total_h+96
    a=seg(t,t0,t0+0.65); sc=0.55+0.45*spring(a)
    if a<=0: return
    y=cy-(1-ease(a))*240
    ck=(card_w,card_h)
    if ck not in _cardcache:
        card=Image.new("RGBA",(card_w,card_h),(0,0,0,0)); d=ImageDraw.Draw(card)
        d.rounded_rectangle([4,4,card_w-4,card_h-4],radius=46,fill=YELLOW+(255,),
                            outline=(255,240,205,255),width=7)
        for yy in range(14,card_h-10,27):
            for xx in range(14+((yy//27)%2)*13,card_w-10,27):
                d.ellipse([xx-18,yy,xx-14,yy+4],fill=(190,110,20,70))
        _cardcache[ck]=card
    card=_cardcache[ck]
    paste(fr,card,cx,y,scale=sc,angle=-1.2*(1-ease(a)))
    ly=y-card_h*sc/2+58*sc
    for i,ln in enumerate(lines):
        s=sizes[i]; col=COLORS.get(ln.get("color","brown"),BROWN)
        lt=t-t0-0.18-i*0.20
        if lt>0:
            if letter_pop and "*" in ln["text"]:
                # per-letter pop with red flash
                letters=[text_layer(c,s,col,shadow=(90,30,10,160),pad=14) for c in ln["text"]]
                widths=[l.width-28 for l in letters]; tw=sum(widths)
                x=cx-tw*sc/2
                for j,lay in enumerate(letters):
                    la=seg(lt,j*0.09,j*0.09+0.4)
                    if la>0:
                        flash=RED if lt-j*0.09<0.16 else col
                        lay2=text_layer(ln["text"][j],s,flash,shadow=(90,30,10,160),pad=14)
                        paste(fr,lay2,x+widths[j]*sc/2,ly+s*0.62*sc,
                              scale=sc*(0.4+0.6*back_out(la)),angle=(1-la)*-14,alpha=clamp01(la*2))
                    x+=widths[j]*sc
            else:
                la=seg(lt,0,0.45)
                lay=text_layer(ln["text"],s,col,shadow=(90,30,10,160))
                paste(fr,lay,cx,ly+s*0.62*sc+(1-ease(la))*70*sc,
                      scale=sc*(0.7+0.3*back_out(la)),alpha=clamp01(la*2.2))
        ly+=int(s*1.06)*sc

def kinetic_lines(fr,lines,cx,cy,t,t0=0.2,highlight=None):
    """Word-by-word slam-in lines. highlight = word text to sweep yellow behind."""
    y=cy
    wi=0
    for ln in lines:
        s=fit_size(ln["text"],W-120,ln.get("size",180))
        words=ln["text"].split(" ")
        layers=[text_layer(wd,s,COLORS.get(ln.get("color","cream"),CREAM)) for wd in words]
        widths=[l.width-52 for l in layers]; gap=int(s*0.24)
        tw=sum(widths)+gap*(len(words)-1); x=cx-tw/2
        for wd,lay,wd_w in zip(words,layers,widths):
            lt=t-t0-wi*0.30; wi+=1
            if lt<=0: x+=wd_w+gap; continue
            a=seg(lt,0,0.34); sc=1.38-0.38*ease(a)
            sx,sy=shake(lt,10,0.3)
            if highlight and wd.strip(".,!?")==highlight and a>0.5:
                hw=max(34,(wd_w+36)*seg(lt,0.18,0.55))
                d=ImageDraw.Draw(fr)
                d.rounded_rectangle([x-18,y-s*0.52,x-18+hw,y+s*0.62],radius=14,fill=YELLOW+(235,))
                lay=text_layer(wd,s,INK)
            paste(fr,lay,x+wd_w/2+sx,y+sy+(1-ease(a))*-60,scale=sc,alpha=clamp01(a*2.4),
                  angle=(1-a)*-5)
            x+=wd_w+gap
        y+=int(s*1.12)

_stampcache={}
def stamp_el(text):
    if text in _stampcache: return _stampcache[text]
    s=fit_size(text,560,110); lay=text_layer(text,s,RED,shadow=None,pad=30)
    im=Image.new("RGBA",(lay.width+36,lay.height+30),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([8,8,im.width-8,im.height-8],radius=18,outline=RED+(255,),width=11)
    d.rounded_rectangle([26,26,im.width-26,im.height-26],radius=12,outline=RED+(200,),width=4)
    im.alpha_composite(lay,(18,15))
    rng=random.Random(5)
    for _ in range(46):  # ink speckle
        x,y=rng.uniform(0,im.width),rng.uniform(0,im.height); r=rng.uniform(1,4)
        d.ellipse([x-r,y-r,x+r,y+r],fill=RED+(rng.randint(60,170),))
    _stampcache[text]=im; return im
def draw_stamp(fr,text,cx,cy,t,t0):
    lt=t-t0
    if lt<=0: return
    a=seg(lt,0,0.30); sc=2.1-1.1*ease(a)
    sx,sy=shake(lt-0.30,13,0.4) if lt>0.30 else (0,0)
    paste(fr,stamp_el(text),cx+sx,cy+sy,scale=sc,angle=-8,alpha=clamp01(a*2))

def hills(fr,base_y,t,color=(26,20,18),amp=46,seed=3,par=0):
    rng=random.Random(seed); pts=[]
    for i in range(13):
        x=i*(W/12); y=base_y+math.sin(i*1.7+seed)*amp*0.5+rng.uniform(-amp,amp)*0.4
        pts.append((x-par,y))
    d=ImageDraw.Draw(fr)
    d.polygon(pts+[(W+60,H),(-60,H)],fill=color+(255,))

def smoke(fr,path_pts,t,t0=0.0,life=1.6):
    """Puffs spawned along rocket path (list of (time,x,y)), expand + fade + drift."""
    d=ImageDraw.Draw(fr)
    for (st,x,y) in path_pts:
        age=t-st
        if age<0 or age>life: continue
        p=age/life; r=16+95*p
        a=int(150*(1-p))
        drift_x=-38*p; drift_y=26*p
        for (ox,oy,rr) in [(0,0,1),(-0.5,0.25,0.65),(0.5,0.3,0.6)]:
            d.ellipse([x+drift_x+ox*r-r*rr,y+drift_y+oy*r-r*rr*0.8,
                       x+drift_x+ox*r+r*rr,y+drift_y+oy*r+r*rr*0.8],
                      fill=(196,186,172,a))

def explosion(fr,cx,cy,t,t0,seed=4):
    """Particle burst + shockwave rings + bloom + debris. Returns shake offset."""
    lt=t-t0
    if lt<=0: return (0,0)
    rng=random.Random(seed)
    # bloom wash
    bloom=math.exp(-lt*2.4)
    paste(fr,GLOW,cx,cy,scale=1.4+3.4*clamp01(lt*1.4),alpha=clamp01(bloom*1.3))
    paste(fr,GLOW_RED,cx,cy,scale=0.8+1.6*clamp01(lt*1.6),alpha=clamp01(bloom*0.9))
    if lt<0.16:
        fr.alpha_composite(Image.new("RGBA",(W,H),(255,244,220,int(175*(1-lt/0.16)))))
    d=ImageDraw.Draw(fr)
    # shockwave rings
    for k in range(3):
        rt=lt-k*0.16
        if rt<=0: continue
        r=60+760*ease(clamp01(rt/1.15)); a=int(220*(1-clamp01(rt/1.15)))
        if a>4:
            d.ellipse([cx-r,cy-r*0.92,cx+r,cy+r*0.92],outline=(255,226,170,a),width=max(3,int(16*(1-rt))))
    # sparks / debris particles
    for i in range(170):
        ang=rng.uniform(0,6.283); sp=rng.uniform(180,980); dl=rng.uniform(0,0.08)
        age=lt-dl
        if age<=0: continue
        drag=1-math.exp(-age*1.6)
        x=cx+math.cos(ang)*sp*drag/1.6; y=cy+math.sin(ang)*sp*drag/1.6+260*age*age
        life=rng.uniform(0.7,1.7); p=age/life
        if p>1: continue
        r=rng.uniform(2.5,8)*(1-p*0.6)
        col=(255,214,130) if p<0.4 else ((247,140,60) if p<0.75 else (150,120,100))
        a=int(255*(1-p))
        # motion streak
        d.line([x-math.cos(ang)*r*4,y-math.sin(ang)*r*4,x,y],fill=col+(a,),width=max(2,int(r)))
        d.ellipse([x-r,y-r,x+r,y+r],fill=col+(a,))
    return shake(lt,20,0.6)

# ------------------------------------------------------------- chart / newspaper paper
_chartcache={}
def chart_paper(t):
    _ck=round(t*6)
    if _ck in _chartcache: return _chartcache[_ck]
    _im=_chart_paper_draw(t); _chartcache[_ck]=_im; return _im
def _chart_paper_draw(t):
    """Lunar chart that draws itself: rings, trajectory, pins, red string."""
    w,h=920,1060; im=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([6,6,w-6,h-6],radius=22,fill=PAPER+(255,),outline=BROWN+(255,),width=6)
    for gx in range(70,w-40,64): d.line([(gx,40),(gx,h-40)],fill=(176,150,112,120),width=2)
    for gy in range(70,h-40,64): d.line([(40,gy),(w-40,gy)],fill=(176,150,112,120),width=2)
    f=serif(52); title="LUNAR CHART — A119"
    d.text(((w-d.textlength(title,font=f))/2,34),title,font=f,fill=INK+(255,))
    d.line([(70,116),(w-70,116)],fill=BROWN+(255,),width=4)
    mcx,mcy,mr=w//2,470,238
    # orbit rings draw-on (arc sweep)
    for k,(rr,col,wd) in enumerate([(mr+58,BROWN,4),(mr+118,TEAL,4),(mr+178,RED,5)]):
        p=ease(seg(t,0.25+k*0.4,1.25+k*0.4))
        if p>0:
            d.arc([mcx-rr,mcy-rr*0.94,mcx+rr,mcy+rr*0.94],start=-90,end=-90+360*p,fill=col+(255,),width=wd)
    # moon disc on chart
    paste(im,EL["moon"],mcx,mcy,scale=(mr*2)/EL["moon"].width) if "moon" in EL else paste(im,moon_layer(rot=t*0.015),mcx,mcy,scale=mr/MOON_R)
    d.ellipse([mcx-mr,mcy-mr,mcx+mr,mcy+mr],outline=INK+(255,),width=5)
    # trajectory arc Earth(bottom-left) -> moon, dashed reveal
    p0=(170,h-230); p1=(330,720); p2=(mcx-120,mcy+150)
    tp=ease(seg(t,0.9,2.3)); steps=44
    prev=None
    for i in range(int(steps*tp)+1):
        u=i/steps
        x=(1-u)**2*p0[0]+2*(1-u)*u*p1[0]+u*u*p2[0]
        y=(1-u)**2*p0[1]+2*(1-u)*u*p1[1]+u*u*p2[1]
        if prev and i%2==0: d.line([prev,(x,y)],fill=RED+(255,),width=6)
        prev=(x,y)
    # earth dot + label
    d.ellipse([p0[0]-30,p0[1]-30,p0[0]+30,p0[1]+30],fill=TEAL+(255,),outline=INK+(255,),width=4)
    d.text((p0[0]-52,p0[1]+42),"EARTH",font=sans(34),fill=INK+(255,))
    # pins drop with bounce + red string
    pins=[(mcx-150,mcy-120),(mcx+170,mcy-60),(mcx+60,mcy+190),(mcx-190,mcy+120)]
    pin_xy=[]
    for i,(px,py) in enumerate(pins):
        lt=t-(1.5+i*0.35)
        if lt<=0: pin_xy.append(None); continue
        drop=ease(seg(lt,0,0.42)); bounce=abs(math.sin(seg(lt,0.42,0.95)*math.pi*2))*(1-seg(lt,0.42,0.95))*26
        yy=py-(1-drop)*340-bounce
        pin_xy.append((px,yy))
        d.polygon([(px-13,yy+16),(px+13,yy+16),(px,yy+52)],fill=RED+(255,))
        d.ellipse([px-24,yy-24,px+24,yy+24],fill=RED+(255,),outline=(255,240,220,255),width=5)
        d.ellipse([px-8,yy-8,px+8,yy+8],fill=(255,240,220,255))
    sp=ease(seg(t,2.9,3.9))
    done=[p for p in pin_xy if p]
    if sp>0 and len(done)>1:
        total=len(done)-1
        for i in range(total):
            lp=clamp01(sp*total-i)
            if lp<=0: break
            a,b=done[i],done[i+1]
            # sagging string: quadratic with droop
            prev=None
            for j in range(17):
                u=j/16*lp
                x=lerp(a[0],b[0],u); y=lerp(a[1],b[1],u)+math.sin(u*math.pi)*36
                if prev: d.line([prev,(x,y)],fill=RED+(235,),width=5)
                prev=(x,y)
    # compass rose spinning slowly
    ccx,ccy=w-150,h-160; ang=t*0.5
    for k in range(4):
        a=ang+k*math.pi/2
        d.polygon([(ccx+math.cos(a)*64,ccy+math.sin(a)*64),
                   (ccx+math.cos(a+2.6)*20,ccy+math.sin(a+2.6)*20),
                   (ccx+math.cos(a-2.6)*20,ccy+math.sin(a-2.6)*20)],fill=BROWN+(255,))
    d.ellipse([ccx-13,ccy-13,ccx+13,ccy+13],fill=RED+(255,))
    # coordinate labels typing in
    lab="LAT  12.4 N    LON  38.1 W"
    n=int(len(lab)*seg(t,1.2,2.6))
    if n>0: d.text((76,h-96),lab[:n],font=sans(36),fill=INK+(255,))
    return im

_papercache={}
def paper_sheet(w=900,h=1180,masthead="THE DAILY CHRONICLE",dateline="1958  •  SPECIAL EDITION"):
    k=(w,h,masthead,dateline)
    if k in _papercache: return _papercache[k].copy()
    im=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([4,4,w-4,h-4],radius=14,fill=(238,224,196,255),outline=(150,124,90,255),width=4)
    rng=random.Random(21)
    for _ in range(260):  # age speckle
        x,y=rng.uniform(10,w-10),rng.uniform(10,h-10); r=rng.uniform(1,3.4)
        d.ellipse([x-r,y-r,x+r,y+r],fill=(176,148,104,rng.randint(40,110)))
    f=serif(86)
    while d.textlength(masthead,font=f)>w-90: f=serif(f.size-4)
    d.text(((w-d.textlength(masthead,font=f))/2,36),masthead,font=f,fill=INK+(255,))
    d.line([(46,150),(w-46,150)],fill=INK+(255,),width=5)
    d.line([(46,164),(w-46,164)],fill=INK+(255,),width=2)
    f2=sans(32); d.text(((w-d.textlength(dateline,font=f2))/2,182),dateline,font=f2,fill=BROWN+(255,))
    d.line([(46,232),(w-46,232)],fill=INK+(255,),width=2)
    # photo box: coded halftone moon+rocket illustration
    px,py,pw,ph=70,262,w-140,400
    d.rectangle([px,py,px+pw,py+ph],fill=(30,34,54,255),outline=INK+(255,),width=5)
    if "moon" in EL:
        paste(im,EL["moon"],px+pw*0.70,py+ph*0.44,scale=330/EL["moon"].width)
        paste(im,EL["rocket"],px+pw*0.28,py+ph*0.56,scale=430/EL["rocket"].width,angle=8)
    else:
        paste(im,moon_layer(rot=0.4),px+pw*0.68,py+ph*0.42,scale=150/MOON_R)
        paste(im,rocket_layer(flame=0.8,seed=3),px+pw*0.26,py+ph*0.56,scale=0.52,angle=-18)
    for yy in range(py+8,py+ph-6,11):  # halftone over photo
        for xx in range(px+8+((yy//11)%2)*6,px+pw-6,11):
            d.ellipse([xx,yy,xx+4,yy+4],fill=(10,8,6,66))
    cap="Officials study lunar charts at a closed briefing."
    fc=serif_i(33); d.text(((w-d.textlength(cap,font=fc))/2,py+ph+16),cap,font=fc,fill=INK+(255,))
    _papercache[k]=im
    return im.copy()
def column_lines(w=900,y0=760,rows=9,reveal=1.0,seed=8):
    im=Image.new("RGBA",(w,420),(0,0,0,0)); d=ImageDraw.Draw(im)
    rng=random.Random(seed)
    for col in range(3):
        x=70+col*272
        for r in range(rows):
            if (r*3+col)/ (rows*3) > reveal: continue
            lw=rng.uniform(190,238)
            d.rounded_rectangle([x,r*42,x+lw,r*42+15],radius=7,fill=(96,82,64,215))
    return im

# ------------------------------------------------------------- v3 photographic cutout layers
EL={}
def _chroma(im):
    arr=np.asarray(im.convert("RGB")).astype(np.float32)
    r,g,b=arr[:,:,0],arr[:,:,1],arr[:,:,2]
    dom=g-np.maximum(r,b)
    alpha=np.clip(1-(dom-18)/70,0,1)
    # despill: cap green at max(r,b)+26
    arr[:,:,1]=np.minimum(g,np.maximum(r,b)+26)
    out=np.dstack([arr,alpha*255]).astype(np.uint8)
    im=Image.fromarray(out,"RGBA")
    a=im.split()[3].filter(ImageFilter.GaussianBlur(1.1))
    # erode slightly to kill fringe: shrink alpha via min filter
    a=a.filter(ImageFilter.MinFilter(3))
    im.putalpha(a)
    return im
def _crop_alpha(im,pad=8):
    bbox=im.split()[3].point(lambda v:255 if v>24 else 0).getbbox()
    if not bbox: return im
    return im.crop((max(0,bbox[0]-pad),max(0,bbox[1]-pad),
                    min(im.width,bbox[2]+pad),min(im.height,bbox[3]+pad)))
def _split_sheet(im,expected):
    a=np.asarray(im.split()[3])>40
    col=a.sum(axis=0)
    runs=[]; start=None
    for x,v in enumerate(col):
        if v>6 and start is None: start=x
        if v<=6 and start is not None:
            if x-start>40: runs.append((start,x))
            start=None
    if start is not None and len(col)-start>40: runs.append((start,len(col)))
    # merge runs separated by tiny gaps
    merged=[]
    for r in runs:
        if merged and r[0]-merged[-1][1]<26: merged[-1]=(merged[-1][0],r[1])
        else: merged.append(r)
    parts=[]
    for (x0,x1) in merged:
        parts.append(_crop_alpha(im.crop((max(0,x0-6),0,min(im.width,x1+6),im.height))))
    if len(parts)!=expected:
        print("WARN split_sheet got",len(parts),"expected",expected)
    return parts
def _cover(im,w,h):
    im=im.convert("RGB"); sc=max(w/im.width,h/im.height)
    im=im.resize((int(im.width*sc+1),int(im.height*sc+1)),Image.LANCZOS)
    x=(im.width-w)//2; y=(im.height-h)//2
    return im.crop((x,y,x+w,y+h)).convert("RGBA")
def _dark(im,f=0.62,blur=0):
    im=im.copy()
    if blur: im=im.filter(ImageFilter.GaussianBlur(blur))
    rgb=ImageEnhance.Brightness(im.convert("RGB")).enhance(f)
    rgb=ImageEnhance.Color(rgb).enhance(1.08)
    return rgb.convert("RGBA")
def _fit_h(im,h):
    return im.resize((max(1,int(im.width*h/im.height)),int(h)),Image.BILINEAR)
def _fit_w(im,w):
    return im.resize((int(w),max(1,int(im.height*w/im.width))),Image.BILINEAR)
def load_elements(cfg,base_dir):
    els=cfg.get("elements",{})
    def p(k):
        v=els.get(k)
        return os.path.join(base_dir,v) if v and not os.path.isabs(v) else v
    if p("figures"):
        sheet=_chroma(Image.open(p("figures")))
        EL["figures"]=[_fit_h(f,1150) for f in _split_sheet(sheet,5)]
    if p("objects"):
        parts=_split_sheet(_chroma(Image.open(p("objects"))),3)
        if len(parts)>=3:
            EL["moon"]=_fit_w(parts[0],1050); EL["earth"]=_fit_w(parts[1],950)
            EL["flag"]=_fit_h(parts[2],620)
    if p("rocket"):
        EL["rocket"]=_fit_w(_crop_alpha(_chroma(Image.open(p("rocket")))),760)
    for k in ("room","bg_rocket","bg_flash","bg_hero","bg_planning"):
        if p(k):
            bg=_cover(Image.open(p(k)),1240,2204)
            if k in ("room","bg_hero"): EL[k+"_dark"]=_dark(bg,0.58)
            if k in ("room","bg_rocket","bg_hero"): EL[k+"_blur"]=_dark(bg,0.5,blur=7)
    # darkened figure variants (silhouette-ish foreground)
    if "figures" in EL:
        EL["figures_dark"]=[]
        for f in EL["figures"]:
            rgb=ImageEnhance.Brightness(f.convert("RGB")).enhance(0.30)
            out=rgb.convert("RGBA"); out.putalpha(f.split()[3])
            EL["figures_dark"].append(out)
        EL["figures_blur"]=[f.filter(ImageFilter.GaussianBlur(3.2)) for f in EL["figures"]]
    print("elements loaded:",{k:(len(v) if isinstance(v,list) else v.size) for k,v in EL.items()},flush=True)
def bg_pan(fr,bg,t,dur,zoom0=1.0,zoom1=1.07,dx=0,dy=0,darken=0.0):
    """Photographic bg layer with slow dolly (scale+drift), never the only motion."""
    p=ease_io(seg(t,0,dur)); z=lerp(zoom0,zoom1,p)
    w,h=int(W*z),int(H*z)
    bk=(id(bg),round(z,2))
    if bk not in _resizecache: _resizecache[bk]=bg.resize((w,h),Image.BILINEAR)
    im=_resizecache[bk]
    ox=int((w-W)/2+dx*(p-0.5)); oy=int((h-H)/2+dy*(p-0.5))
    ox=max(0,min(w-W,ox)); oy=max(0,min(h-H,oy))
    fr.alpha_composite(im.crop((ox,oy,ox+W,oy+H)))
    if darken>0:
        fr.alpha_composite(Image.new("RGBA",(W,H),(12,7,4,int(255*darken))))
_shadowcache={}; _resizecache={}; _rotcache={}
def paste_el(fr,el,cx,cy,h=None,w=None,angle=0.0,alpha=1.0,shadow=0.45,cache=True):
    h=int(round(h/16)*16) if h else None; w=int(round(w/16)*16) if w else None
    key=(id(el),h or 0,w or 0) if cache else ('tmp',id(el),h or 0,w or 0,el.size)
    if not cache:
        r=_fit_h(el,h) if h else (_fit_w(el,w) if w else el)
        if shadow>0:
            sh=Image.new("RGBA",r.size,(0,0,0,0))
            sh.putalpha(r.split()[3].point(lambda v:int(v*shadow)))
            paste(fr,sh.filter(ImageFilter.GaussianBlur(14)),cx+16,cy+22,angle=angle,alpha=alpha)
        paste(fr,r,cx,cy,angle=angle,alpha=alpha); return
    if key not in _resizecache:
        r=_fit_h(el,h) if h else (_fit_w(el,w) if w else el)
        _resizecache[key]=r
        if shadow>0:
            sh=Image.new("RGBA",r.size,(0,0,0,0))
            sh.putalpha(r.split()[3].point(lambda v:int(v*shadow)))
            _shadowcache[key]=sh.filter(ImageFilter.GaussianBlur(14))
    el=_resizecache[key]
    aq=round(angle*2)/2
    rk=(key,aq)
    if rk not in _rotcache:
        _rotcache[rk]=el.rotate(aq,expand=True,resample=Image.BILINEAR) if aq else el
        if shadow>0 and key in _shadowcache:
            sh=_shadowcache[key]
            _rotcache[(key,aq,'s')]=sh.rotate(aq,expand=True,resample=Image.BILINEAR) if aq else sh
    if shadow>0 and (key,aq,'s') in _rotcache:
        paste(fr,_rotcache[(key,aq,'s')],cx+16,cy+22,alpha=alpha)
    paste(fr,_rotcache[rk],cx,cy,alpha=alpha)
_fgrng=random.Random(77)
_FG=[(_fgrng.uniform(0,W),_fgrng.uniform(0,H),_fgrng.uniform(0,6.28),_fgrng.uniform(0.4,1.6),_fgrng.uniform(1.6,3.6)) for _ in range(48)]
def fg_particles(fr,t,n=42,speed=1.0,warm=True):
    """Foreground dust/embers streaking past camera (parallax depth cue)."""
    d=ImageDraw.Draw(fr)
    for i in range(n):
        bx,by,ph,depth,_pr=_FG[i%len(_FG)]
        x=(bx-t*46*speed*depth)%W; y=(by+t*22*speed*depth+math.sin(t*2+ph)*12)%H
        r=depth*_pr; tw=0.4+0.6*abs(math.sin(t*2.6+ph))
        col=(255,214,150) if warm else (230,236,255)
        d.ellipse([x-r,y-r,x+r,y+r],fill=col+(int(150*tw),))
        if depth>1.25:
            d.line([(x,y),(x+r*7,y-r*3)],fill=col+(int(70*tw),),width=2)
def light_leak(fr,t):
    x=W*(0.85-0.25*math.sin(t*0.35)); y=H*0.16
    paste(fr,GLOW_RED,x,y,scale=1.5+0.2*math.sin(t*1.3),alpha=0.20)
def dark_band(fr,y0,y1,alpha=165):
    band=Image.new("RGBA",(W,y1-y0),(10,6,4,0))
    arr=np.zeros((y1-y0,W,4),dtype=np.uint8)
    yy=np.linspace(0,1,y1-y0)
    a=(np.sin(yy*np.pi)**0.7*alpha).astype(np.uint8)
    arr[:,:,0]=10; arr[:,:,1]=6; arr[:,:,2]=4; arr[:,:,3]=a[:,None]
    fr.alpha_composite(Image.fromarray(arr),(0,y0))
def flame_glow(fr,x,y,t,scale=1.0):
    fl=0.85+0.3*abs(math.sin(t*23))+0.15*math.sin(t*41)
    paste(fr,GLOW,x,y,scale=0.42*scale*fl,alpha=0.95)
    paste(fr,GLOW_RED,x,y,scale=0.26*scale*fl,alpha=0.9)
    d=ImageDraw.Draw(fr)
    for k in range(3):
        L=(120-k*32)*scale*fl; wid=(46-k*13)*scale
        col=[(247,140,40),(247,178,44),(255,236,180)][k]
        d.polygon([(x-wid*0.4,y-wid*0.4),(x+wid*0.4,y+wid*0.4),(x-L*0.72,y+L*0.72)],fill=col+(235,))


_figpartcache={}
def _fig_parts(el):
    k=id(el)
    if k not in _figpartcache:
        h=el.height; neck=int(h*0.205)
        head=el.crop((0,0,el.width,int(h*0.26)))
        body=el.crop((0,neck,el.width,h))
        _figpartcache[k]=(head,body,neck/h)
    return _figpartcache[k]
def paste_figure(fr,el,cx,cy,h,t,phase=0.0,alpha=1.0,shadow=0.45):
    """Photographic figure with life: breathing scale, sway, head micro-rotate."""
    breathe=1+0.008*math.sin(t*1.7+phase)
    hh=h*breathe; sway=math.sin(t*1.15+phase)*7
    head,body,nf=_fig_parts(el)
    body_h=hh*(1-nf); head_h=hh*0.26
    top=cy-hh/2
    # warm rim glow behind figure
    paste(fr,GLOW,cx+sway,cy-hh*0.18,scale=hh/1500,alpha=0.30)
    paste_el(fr,body,cx+sway*0.6,top+hh*nf+body_h/2,h=body_h,
             angle=math.sin(t*1.1+phase)*0.55,alpha=alpha,shadow=shadow)
    head_ang=math.sin(t*0.9+phase*1.7)*2.1
    paste_el(fr,head,cx+sway+math.sin(t*0.9+phase)*5,top+head_h/2,h=head_h,
             angle=head_ang,alpha=alpha,shadow=0)
def fg_scraps(fr,t,n=3):
    """Big blurred paper scraps passing close to camera (foreground depth)."""
    for i in range(n):
        sp=260+i*90
        x=((i*430+t*sp)%(W+700))-350
        y=300+i*560+math.sin(t*1.8+i*2.1)*46
        el=MEMOS[i%2].filter(ImageFilter.GaussianBlur(6))
        paste_el(fr,el,x,y,w=300+i*60,angle=math.sin(t*2.2+i)*16,alpha=0.34,shadow=0,cache=False)

# ------------------------------------------------------------- scenes v3
def scene_hook(fr,t,dur,cfg):
    bg_pan(fr,EL["bg_rocket_blur"],t,dur,1.06,1.16,dx=-70,dy=40,darken=0.42)
    draw_stars(fr,t,t*30,t*10)
    # Moon cutout layer rises right, glow pulses
    mp=ease(seg(t,0,2.8))
    mx=lerp(880,790,mp); my=lerp(980,860,mp)
    paste(fr,GLOW,mx,my,scale=1.55+0.08*math.sin(t*2.1),alpha=0.75)
    paste_el(fr,EL["moon"],mx,my,w=lerp(700,840,mp),angle=math.sin(t*0.4)*1.2,shadow=0)
    # rocket cutout flies diagonally, flame + smoke trail
    rp=ease_io(seg(t,0.3,dur-0.4))
    rx=lerp(150,760,rp); ry=lerp(1580,920,rp)+math.sin(t*2.6)*12
    path=[]
    for k in range(24):
        st=0.3+k*(dur-0.7)/24; pp=ease_io(seg(st,0.3,dur-0.4))
        path.append((st+0.2,lerp(150,760,pp)-190,lerp(1580,920,pp)+190))
    smoke(fr,path,t,life=1.8)
    flame_glow(fr,rx-262,ry+262,t,scale=1.45)
    paste_el(fr,EL["rocket"],rx,ry,w=780,angle=math.sin(t*3)*2.6+math.sin(t*1.3)*2,shadow=0.3)
    fg_particles(fr,t,64,speed=1.35)
    fg_scraps(fr,t,2)
    light_leak(fr,t)
    billboard(fr,cfg["lines"],W/2,405,t,t0=0.45,card_w=990)
    sub="WASN'T SCIENCE FICTION"
    n=int(len(sub)*seg(t,2.0,3.1))
    if n>0:
        dark_band(fr,1480,1700,150)
        lay=text_layer(sub[:n],88,CREAM)
        paste(fr,lay,W/2,1640)
        if n<len(sub) and int(t*6)%2==0:
            d=ImageDraw.Draw(fr)
            d.rectangle([W/2+lay.width/2-32,1546,W/2+lay.width/2-8,1632],fill=YELLOW+(255,))

def _memo_sheet(i):
    sheet=Image.new("RGBA",(330,430),(0,0,0,0)); sd=ImageDraw.Draw(sheet)
    sd.rounded_rectangle([4,4,326,426],radius=10,fill=PAPER+(255,),outline=BROWN+(255,),width=4)
    sd.text((26,22),"MEMO 119",font=sans(38),fill=RED+(255,))
    for r in range(8):
        sd.rounded_rectangle([26,92+r*40,26+random.Random(r+i).uniform(190,272),104+r*40],radius=6,fill=(110,94,72,220))
    draw_trefoil(sd,272,372,34,RED)
    return sheet
MEMOS=[_memo_sheet(0),_memo_sheet(1)]

def scene_planning(fr,t,dur,cfg):
    bg_pan(fr,EL["room_dark"],t,dur,1.0,1.09,dx=60,dy=-30,darken=0.10)
    # lamp flicker glow top
    paste(fr,GLOW,W/2+math.sin(t*1.15)*40,300,scale=1.1,alpha=0.34+0.07*math.sin(t*17))
    # chart graphic layer draws itself, center
    cp=ease(seg(t,0.1,1.0))
    chart=chart_paper(t)
    paste_el(fr,chart,W/2,655+(1-cp)*460,w=815,angle=lerp(-5,-1.6,cp)+math.sin(t*0.9)*0.35,shadow=0.5)
    # photographic figures flanking, slide in + bob (separate layers)
    figs=EL["figures"]; rise=ease(seg(t,0.35,1.2))
    bob1=math.sin(t*2.1)*8; bob2=math.sin(t*2.1+1.5)*8
    paste_figure(fr,figs[1],185,1400+bob1+(1-rise)*560,1280,t,phase=0.4)
    paste_figure(fr,figs[4],900,1400+bob2+(1-rise)*560,1280,t,phase=2.2)
    # fluttering memos foreground
    for i,(px,py,ang) in enumerate([(125,1260,-9),(955,1230,7)]):
        pp=ease(seg(t,0.8+i*0.35,1.6+i*0.35))
        paste_el(fr,MEMOS[i],lerp(px-430 if i==0 else px+430,px,pp),py+math.sin(t*2+i*2)*9,
                 w=160,angle=ang+math.sin(t*1.7+i)*2.2,shadow=0.4)
    fg_particles(fr,t,36,speed=0.6)
    fg_scraps(fr,t,2)
    dark_band(fr,1420,1920,175)
    cnt=int(lerp(1900,1950,ease(seg(t,0.5,1.7))))
    lay=text_layer(str(cnt)+"s" if cnt>=1950 else str(cnt),148,YELLOW)
    paste(fr,lay,W/2,1515,scale=0.7+0.3*back_out(seg(t,0.5,1.0)))
    kinetic_lines(fr,[cfg["lines"][1]] if len(cfg["lines"])>1 else cfg["lines"],W/2,1690,t,t0=1.55)
    if cfg.get("stamp"):
        draw_stamp(fr,cfg["stamp"],615,330,t,t0=3.1)

def scene_flash(fr,t,dur,cfg):
    fr.alpha_composite(BG_SPACE)
    draw_stars(fr,t,t*20,t*7)
    # Moon cutout upper right, Earth cutout bottom — separate layers, slow drift
    mx=770+math.sin(t*0.5)*14; my=500+math.cos(t*0.4)*10
    paste(fr,GLOW,mx,my,scale=1.35+0.07*math.sin(t*2.1),alpha=0.7)
    paste_el(fr,EL["moon"],mx,my,w=760,angle=math.sin(t*0.35)*1.0,shadow=0)
    ex=W/2+math.sin(t*0.3)*20; ey=2050
    paste_el(fr,EL["earth"],ex,ey,w=1180,angle=math.sin(t*0.25)*1.4,shadow=0)
    paste(fr,GLOW,W/2,1630,scale=1.6,alpha=0.30)
    # rocket arcs Earth -> Moon, dashed trail draws
    t0,t1=0.45,2.55
    u=ease_io(seg(t,t0,t1))
    p0=(320,1480); p1=(330,820); p2=(600,640)
    def bez(u):
        return ((1-u)**2*p0[0]+2*(1-u)*u*p1[0]+u*u*p2[0],
                (1-u)**2*p0[1]+2*(1-u)*u*p1[1]+u*u*p2[1])
    d=ImageDraw.Draw(fr); prev=None
    for i in range(41):
        uu=i/40*u; x,y=bez(uu)
        if prev and i%2==0: d.line([prev,(x,y)],fill=(255,214,150,225),width=6)
        prev=(x,y)
    if t<t1:
        rx,ry=bez(u)
        path=[(t0+k*0.14,)+bez(ease_io(seg(t0+k*0.14,t0,t1))) for k in range(16)]
        path=[(st,x-70,y+80) for (st,x,y) in path]
        smoke(fr,path,t,life=1.25)
        flame_glow(fr,rx-95,ry+95,t,scale=0.62)
        paste_el(fr,EL["rocket"],rx,ry,w=410,angle=lerp(18,-6,u),shadow=0.25)
    sx,sy=explosion(fr,600,640,t,2.55)
    fg_particles(fr,t,40,speed=1.0)
    if t>2.45:
        dark_band(fr,1180,1520,160)
        kinetic_lines(fr,cfg["lines"],W/2+sx,1300+sy,t,t0=2.62)

def scene_power(fr,t,dur,cfg):
    bg_pan(fr,EL["bg_hero_blur"],t,dur,1.03,1.11,dx=50,dy=20,darken=0.42)
    draw_stars(fr,t,t*16,t*6)
    # rotating rays behind badge
    d=ImageDraw.Draw(fr); cx,cy=W/2,640
    for k in range(24):
        a=t*0.35+k*math.pi/12
        r1,r2=210,560+60*math.sin(t*2+k)
        d.polygon([(cx+math.cos(a-0.05)*r1,cy+math.sin(a-0.05)*r1),
                   (cx+math.cos(a+0.05)*r1,cy+math.sin(a+0.05)*r1),
                   (cx+math.cos(a)*r2,cy+math.sin(a)*r2)],fill=(247,178,44,44))
    # Moon + flag cutouts
    paste(fr,GLOW,800,430,scale=1.1,alpha=0.55)
    paste_el(fr,EL["moon"],800,430,w=470,angle=math.sin(t*0.4),shadow=0)
    fw=250+22*math.sin(t*5.2)
    paste_el(fr,EL["flag"],735,470,w=fw,angle=math.sin(t*3.1)*2.4,shadow=0.3)
    # trefoil badge spins/scales in, pulse rings
    ba=seg(t,0.25,1.0); bsc=(0.3+0.7*back_out(ba))*(1+0.03*math.sin(t*3))
    for k in range(3):
        rt=((t*0.55+k/3)%1.0); r=190+300*rt
        d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=(247,178,44,int(150*(1-rt))),width=6)
    paste(fr,BADGE,cx,cy,scale=bsc*1.45,angle=lerp(-160,0,ease(ba))+math.sin(t*1.4)*4)
    # orbiting pins
    for k in range(5):
        a=t*0.9+k*1.256; px=cx+math.cos(a)*430; py=cy+math.sin(a)*330
        d.ellipse([px-17,py-17,px+17,py+17],fill=RED+(255,),outline=(255,240,220,255),width=4)
    # figures at edges parallax
    figs=EL["figures"]; rise=ease(seg(t,0.3,1.1))
    paste_figure(fr,figs[0],175,1440+math.sin(t*2)*8+(1-rise)*480,1150,t,phase=1.1)
    paste_figure(fr,figs[3],910,1440+math.sin(t*2+1.4)*8+(1-rise)*480,1150,t,phase=3.0)
    fg_particles(fr,t,34,speed=0.8)
    dark_band(fr,1050,1520,165)
    kinetic_lines(fr,cfg["lines"],W/2,1210,t,t0=0.85,highlight="POWER")

def scene_newspaper(fr,t,dur,cfg):
    bg_pan(fr,EL["room_blur"],t,dur,1.02,1.09,dx=-40,dy=20,darken=0.25)
    paste(fr,GLOW,W/2,420,scale=1.3,alpha=0.30)
    # back pages fan out
    for i,ang in enumerate([-13,11]):
        pp=ease(seg(t,0.15+i*0.2,0.95+i*0.2))
        page=paper_sheet(900,1180,cfg.get("masthead","THE DAILY CHRONICLE"),cfg.get("dateline","1958"))
        paste_el(fr,page,W/2+(i*2-1)*135*pp,920, w=950,angle=ang*pp+math.sin(t*1.6+i*2)*0.8,shadow=0.5)
    # main page flip-in: squeeze turn + settle, slight sway after
    fp=ease_io(seg(t,0.1,0.85))
    page=paper_sheet(900,1180,cfg.get("masthead","THE DAILY CHRONICLE"),cfg.get("dateline","1958"))
    squeeze=abs(math.cos(fp*math.pi*0.5)) if fp<1 else 1.0
    pw=max(60,int(975*(0.25+0.75*squeeze)))
    paste_el(fr,page,W/2,915,w=pw,angle=lerp(-9,-2.4,fp)+math.sin(t*1.1)*0.5,shadow=0.55)
    if fp>0.75:
        # columns print in + headline cards stack with typewriter
        paste(fr,column_lines(900,760,9,reveal=seg(t,1.0,2.2)),W/2,930+300,scale=0.98)
        d=ImageDraw.Draw(fr)
        for i,hl in enumerate(cfg.get("headlines",[])):
            lt=t-(1.15+i*0.62)
            if lt<=0: continue
            a=ease(seg(lt,0,0.4)); cy=1185+i*185-(1-a)*160
            card=Image.new("RGBA",(860,168),(0,0,0,0)); cd=ImageDraw.Draw(card)
            cd.rounded_rectangle([4,4,856,164],radius=14,fill=(244,232,204,255),outline=BROWN+(255,),width=5)
            cd.rectangle([4,4,26,164],fill=RED+(255,))
            txt=hl["text"]; n=int(len(txt)*seg(lt,0.1,0.85))
            f=cond(fit_size(txt,780,74))
            cd.text((48,18),txt[:n],font=f,fill=INK+(255,))
            if n<len(txt) and int(t*7)%2==0:
                x=48+cd.textlength(txt[:n],font=f)
                cd.rectangle([x+6,26,x+22,86],fill=RED+(255,))
            cd.text((48,108),hl.get("sub",""),font=serif_i(36),fill=BROWN+(255,))
            paste_el(fr,card,W/2,cy,w=860,angle=lerp(-4,[-1.6,1.3,-0.8][i%3],a),alpha=clamp01(a*2),shadow=0.45,cache=False)
        # red circle draws around top headline
        cp2=seg(t,2.6,3.5)
        if cp2>0:
            d.arc([150,1095,930,1275],start=-90,end=-90+360*ease(cp2),fill=RED+(255,),width=9)
    # foreground paper scraps drift
    for i in (0,2):
        px=(70+i*470+math.sin(t*0.9+i*2)*18); py=260+((t*70+i*620)%1450)
        paste_el(fr,MEMOS[i%2],px,py,w=118,angle=math.sin(t*2+i)*14,alpha=0.7,shadow=0.3)
    fg_particles(fr,t,30,speed=0.55)
    fg_scraps(fr,t,3)

def scene_strangest(fr,t,dur,cfg):
    fr.alpha_composite(BG_SPACE)
    draw_stars(fr,t,t*44,t*16)
    # Moon pushes toward camera
    mp=ease_io(seg(t,0,dur))
    mx,my=W/2,760
    paste(fr,GLOW,mx,my,scale=lerp(1.3,2.1,mp),alpha=0.8)
    paste_el(fr,EL["moon"],mx,my,w=lerp(700,1080,mp),angle=math.sin(t*0.5)*1.4,shadow=0)
    # dark photographic figures foreground parallax
    figs=EL["figures_dark"]
    paste_figure(fr,figs[1],200+math.sin(t*1.6)*18,1470+math.sin(t*2.2)*9,1240,t,phase=0.8,shadow=0)
    paste_figure(fr,figs[4],885-math.sin(t*1.6)*18,1470+math.sin(t*2.2+1.3)*9,1240,t,phase=2.6,shadow=0)
    paste_figure(fr,figs[2],W/2,1550+math.sin(t*2)*7,1400,t,phase=1.7,shadow=0)
    # spark bursts
    d=ImageDraw.Draw(fr); rng=random.Random(31)
    for i in range(26):
        a=rng.uniform(0,6.28); rr=((t*260+i*97)%520)
        x=mx+math.cos(a)*rr; y=my+math.sin(a)*rr*0.8
        al=int(200*(1-rr/520)); r=rng.uniform(2,5)
        d.ellipse([x-r,y-r,x+r,y+r],fill=(255,220,160,al))
    fg_particles(fr,t,40,speed=1.3)
    dark_band(fr,240,700,150)
    # letter-by-letter type
    y=390
    for li,ln in enumerate(cfg["lines"]):
        s=fit_size(ln["text"],W-140,ln.get("size",180))
        col=COLORS.get(ln.get("color","cream"),CREAM)
        letters=[text_layer(c,s,col,pad=14) for c in ln["text"]]
        widths=[l.width-28 for l in letters]; tw=sum(widths); x=W/2-tw/2
        for j,lay in enumerate(letters):
            lt=t-0.25-li*0.55-j*0.055
            if lt>0:
                a=seg(lt,0,0.32)
                paste(fr,lay,x+widths[j]/2,y,scale=0.4+0.6*back_out(a),alpha=clamp01(a*2.4),
                      angle=(1-a)*-16)
            x+=widths[j]
        y+=int(s*1.14)

def scene_finale(fr,t,dur,cfg):
    bg_pan(fr,EL["bg_hero_dark"],t,dur,1.04,1.13,dx=0,dy=30,darken=0.34)
    draw_stars(fr,t,t*24,t*9)
    # giant Moon behind figures (thumbnail composition, original people)
    mp=ease(seg(t,0,2.2))
    mx,my=W/2,lerp(1120,980,mp)
    paste(fr,GLOW,mx,my-260,scale=2.0+0.1*math.sin(t*2.1),alpha=0.85)
    paste_el(fr,EL["moon"],mx,my,w=lerp(1080,1260,mp),angle=math.sin(t*0.35)*0.8,shadow=0)
    figs=EL["figures"]; blur=EL["figures_blur"]
    # back row (blurred, smaller) rises first: officer, scientist, scientist, officer
    back=[(0,105,1210,1080),(1,315,1180,1150),(3,770,1180,1150),(4,978,1210,1080)]
    for i,(fi,px,py,hh) in enumerate(back):
        rp=ease(seg(t,0.25+i*0.22,1.25+i*0.22))
        paste_figure(fr,blur[fi],px,py+math.sin(t*1.9+i*1.3)*7+(1-rp)*620,hh,t,phase=i*1.35,alpha=0.97)
    # lead scientist front center, biggest
    rp=ease(seg(t,0.75,1.85))
    paste_figure(fr,figs[2],W/2,1505+math.sin(t*1.9+2)*6+(1-rp)*720,1540,t,phase=2.0)
    fg_particles(fr,t,54,speed=1.0)
    fg_scraps(fr,t,2)
    light_leak(fr,t)
    billboard(fr,cfg["lines"],W/2,415,t,t0=1.0,card_w=1000,letter_pop=True)
    # halftone sweep band across finale
    sp=seg(t,2.6,4.1)
    if 0<sp<1:
        band=Image.new("RGBA",(340,H),(255,226,170,int(52*math.sin(math.pi*sp))))
        fr.alpha_composite(band.rotate(14,expand=True,resample=Image.BILINEAR),
                           (int(lerp(-500,W+200,sp)),-260))

SCENES={"hook":scene_hook,"planning":scene_planning,"flash":scene_flash,
        "power":scene_power,"newspaper":scene_newspaper,"strangest":scene_strangest,
        "finale":scene_finale}

# ------------------------------------------------------------- living grade
def _halftone(alpha=30,step=9,r=2.0):
    tile=Image.new("RGBA",(step*2,step*2),(0,0,0,0)); d=ImageDraw.Draw(tile)
    for (x,y) in [(step//2,step//2),(step+step//2,step+step//2)]:
        d.ellipse([x-r,y-r,x+r,y+r],fill=(12,7,4,alpha))
    ov=Image.new("RGBA",(W+36,H+36),(0,0,0,0))
    for yy in range(0,H+36,step*2):
        for xx in range(0,W+36,step*2): ov.paste(tile,(xx,yy))
    return ov
HALFTONE=_halftone(alpha=20,step=7,r=1.5)
def _vignette(alpha=150):
    yy,xx=np.mgrid[0:240,0:135].astype(np.float32)
    dist=np.sqrt(((xx-67)/75)**2+((yy-120)/135)**2)
    a=np.clip((dist-0.55)*alpha,0,alpha).astype(np.uint8)
    im=Image.fromarray(a).resize((W,H),Image.BILINEAR)
    ov=Image.new("RGBA",(W,H),(8,4,2,0)); ov.putalpha(im); return ov
VIGNETTE=_vignette(alpha=185)
GRAINS=[]
for _i in range(6):
    _a=np.random.randint(0,255,(H//2,W//2),dtype=np.uint8)
    _im=Image.fromarray(_a).resize((W,H),Image.NEAREST).convert("RGBA"); _im.putalpha(15)
    GRAINS.append(_im)
WARM=Image.new("RGBA",(W,H),(255,140,40,24))
_GRADE_OV=[]
for _gi in range(6):
    for _oi in range(2):
        _ov=Image.new("RGBA",(W,H),(0,0,0,0))
        _ox=_oi*3; _oy=(_oi*2)%18
        _ov.alpha_composite(HALFTONE.crop((_ox,_oy,_ox+W,_oy+H)))
        _ov.alpha_composite(GRAINS[_gi]); _ov.alpha_composite(VIGNETTE); _ov.alpha_composite(WARM)
        _GRADE_OV.append(_ov)
def grade(fr,fi,t):
    fr.alpha_composite(_GRADE_OV[(fi%6)*2+int(t*7)%2])
    d=ImageDraw.Draw(fr); rng=random.Random(fi*7+3)
    for _ in range(3):
        if rng.random()<0.55:
            x=rng.uniform(0,W); y0=rng.uniform(0,H*0.5); ln=rng.uniform(200,900)
            d.line([(x,y0),(x+rng.uniform(-6,6),y0+ln)],fill=(255,244,220,rng.randint(26,74)),width=2)
    for _ in range(7):
        x,y=rng.uniform(0,W),rng.uniform(0,H); r=rng.uniform(1.5,4.5)
        d.ellipse([x-r,y-r,x+r,y+r],fill=(20,12,8,rng.randint(50,120)))
    return fr

# ------------------------------------------------------------- audio (v1 route kept)
SR=44100
def synth_music_sfx(dur,events):
    n=int(dur*SR); t=np.arange(n)/SR; music=np.zeros(n)
    for f,a in [(55,0.16),(82.4,0.10),(110,0.07),(164.8,0.045)]:
        music+=a*np.sin(2*np.pi*f*t)*(0.8+0.2*np.sin(2*np.pi*0.13*t))
    beat=0.0
    while beat<dur:
        i0=int(beat*SR); L=int(0.32*SR)
        env=np.exp(-np.arange(L)/(0.09*SR))
        segm=0.34*np.sin(2*np.pi*58*np.arange(L)/SR)*env
        music[i0:i0+L]+=segm[:max(0,n-i0)]; beat+=1.0
    notes=[220,261.6,329.6,392,329.6,261.6]
    for k in range(int(dur/2)):
        i0=int((k*2+0.5)*SR); L=int(0.9*SR); f=notes[k%len(notes)]
        env=np.exp(-np.arange(L)/(0.35*SR))
        segm=(np.sin(2*np.pi*f*np.arange(L)/SR)+0.4*np.sin(4*np.pi*f*np.arange(L)/SR))*env*0.075
        music[i0:i0+L]+=segm[:max(0,n-i0)]
    rng=np.random.default_rng(3); sfx=np.zeros(n)
    for ev in events:
        kind,at=ev["kind"],ev["at"]; i0=int(at*SR)
        if kind=="boom":
            L=int(1.6*SR); tt=np.arange(L)/SR
            segm=np.sin(2*np.pi*(90-55*tt)*tt)*np.exp(-tt*2.6)*0.9+rng.normal(0,0.25,L)*np.exp(-tt*5)
        elif kind=="whoosh":
            L=int(0.45*SR); tt=np.arange(L)/SR
            segm=rng.normal(0,0.5,L)*np.sin(np.pi*tt/0.45)**2
            segm=np.convolve(segm,np.ones(60)/60,mode="same")*2.2
        elif kind=="stamp":
            L=int(0.22*SR); tt=np.arange(L)/SR
            segm=np.sin(2*np.pi*95*tt)*np.exp(-tt*22)*0.8+rng.normal(0,0.2,L)*np.exp(-tt*30)
        elif kind=="ticks":
            segm=np.zeros(int(1.7*SR))
            for k in range(14):
                j=int(k*0.115*SR); L2=int(0.03*SR)
                segm[j:j+L2]+=rng.normal(0,0.5,L2)*np.exp(-np.arange(L2)/(0.006*SR))
        elif kind=="paper":
            L=int(0.8*SR); tt=np.arange(L)/SR
            segm=rng.normal(0,0.4,L)*np.sin(np.pi*tt/0.8)**1.5
            segm=np.convolve(segm,np.ones(24)/24,mode="same")*1.8
        elif kind=="pop":
            L=int(0.18*SR); tt=np.arange(L)/SR
            segm=np.sin(2*np.pi*(420+500*tt)*tt)*np.exp(-tt*16)*0.35
        else: continue
        end=min(n,i0+len(segm)); sfx[i0:end]+=segm[:end-i0]
    return music,sfx
def write_wav(path,data):
    data=np.clip(data,-0.98,0.98)
    with wave.open(path,"wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes((data*32767).astype(np.int16).tobytes())
def dur_of(p):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries",
        "format=duration","-of","csv=p=0",p]))
def make_voice(lines,lang,work):
    files=[]
    for i,text in enumerate(lines):
        raw=os.path.join(work,f"vo{i}_raw.mp3"); tight=os.path.join(work,f"vo{i}.wav")
        url="https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl="+lang+"&q="+urllib.parse.quote(text)
        req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
        open(raw,"wb").write(urllib.request.urlopen(req,timeout=30).read())
        subprocess.run(["ffmpeg","-y","-v","error","-i",raw,"-af",
            "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,"
            "areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08,areverse,"
            "silenceremove=stop_periods=-1:stop_threshold=-42dB:stop_silence=0.10,"
            "atempo=1.07,loudnorm=I=-16:TP=-1.5:LRA=7,aresample=44100",tight],check=True)
        files.append((tight,dur_of(tight)))
    return files

# ------------------------------------------------------------- timeline / transitions
class Timeline:
    def __init__(self,cfg,durs):
        self.cfg=cfg; self.durs=durs; self.starts=[]; cur=0.0
        for d in durs: self.starts.append(cur); cur+=d
        self.total=cur+cfg.get("tail",0.0)
    def scene_frame(self,idx,lt,fi):
        cfg=self.cfg["scenes"][idx]
        fr=Image.new("RGBA",(W,H),(16,12,10,255))
        SCENES[cfg["type"]](fr,lt,self.durs[idx],cfg)
        return fr
    def frame(self,t,fi):
        idx=len(self.durs)-1
        for i in range(len(self.durs)):
            if self.starts[i]<=t<self.starts[i]+self.durs[i]: idx=i; break
        lt=t-self.starts[idx]
        fr=self.scene_frame(idx,min(lt,self.durs[idx]-0.001),fi)
        # animated transition INTO this scene (first 0.34s)
        if idx>0 and lt<0.34:
            kind=self.cfg["scenes"][idx].get("transition","whip")
            p=ease_io(lt/0.34)
            prev=self.scene_frame(idx-1,self.durs[idx-1]-0.34+lt,fi)
            if kind=="whip":
                out=Image.new("RGBA",(W,H),(16,12,10,255))
                out.alpha_composite(prev,(int(-p*W*1.05),0))
                out.alpha_composite(fr,(int((1-p)*W*1.05),0))
                d=ImageDraw.Draw(out); rng=random.Random(fi)
                for _ in range(26):  # motion streaks
                    y=rng.uniform(0,H); x=rng.uniform(0,W); ln=rng.uniform(120,420)
                    d.line([(x,y),(x+ln,y)],fill=(255,238,205,int(120*math.sin(math.pi*p))),width=5)
                fr=out
            elif kind=="paper":
                # jagged tear reveal top->down
                mask=Image.new("L",(W,H),0); md=ImageDraw.Draw(mask)
                edge=p*(H+240)-120; rng=random.Random(17); pts=[(0,0),(W,0)]
                for i in range(24,-1,-1):
                    pts.append((i*W/24,edge+rng.uniform(-46,46)))
                md.polygon(pts,fill=255)
                fr=Image.composite(fr,prev,mask)
                d=ImageDraw.Draw(fr)
                d.line([(0,edge),(W,edge)],fill=(255,246,224,200),width=7)
            elif kind=="flash":
                fr=Image.blend(prev,fr,p)
                fr.alpha_composite(Image.new("RGBA",(W,H),(255,244,220,int(190*math.sin(math.pi*p)))))
            elif kind=="zoom":
                out=prev.copy()
                paste(out,fr,W/2,H/2,scale=lerp(1.45,1.0,p),alpha=clamp01(p*1.6))
                fr=out
        # subtle handheld drift
        hx=int(math.sin(t*0.9)*5); hy=int(math.cos(t*0.7)*4)
        if hx or hy:
            fr2=Image.new("RGBA",(W,H),(10,6,4,255)); fr2.alpha_composite(fr,(hx,hy)); fr=fr2
        fr=grade(fr,fi,t)
        # small low word-by-word captions synced to voice
        cap=self.cfg["scenes"][idx].get("caption")
        if cap:
            words=cap.split(); vo=self.cfg["scenes"][idx].get("vo_dur",3.0)
            ct=lt-0.12
            if 0<=ct<vo+0.25:
                wi=min(len(words)-1,int(ct/vo*len(words)))
                f=sans(40); d=ImageDraw.Draw(fr)
                widths=[d.textlength(w+" ",font=f) for w in words]
                # window of up to 5 words around current
                a0=max(0,min(wi-1,len(words)-4)); show=words[a0:a0+4]
                sw=[d.textlength(w+" ",font=f) for w in show]; tw=sum(sw)
                x=max(36,min(W-36-tw,W/2-tw/2)); y=1802
                d.rounded_rectangle([x-26,y-14,x+tw+14,y+66],radius=22,fill=(12,7,4,185))
                for j,w in enumerate(show):
                    col=YELLOW if a0+j==wi else CREAM
                    d.text((x,y),w,font=f,fill=col+(255,)); x+=sw[j]
        if t>self.total-0.55:
            fr=Image.blend(fr.convert("RGB"),Image.new("RGB",(W,H),(10,6,4)),
                           clamp01((t-(self.total-0.55))/0.55)).convert("RGBA")
        return fr.convert("RGB")

def main():
    cfg_path,out=sys.argv[1],sys.argv[2]
    no_voice="--no-voice" in sys.argv
    stills=sys.argv[sys.argv.index("--stills")+1] if "--stills" in sys.argv else None
    sheet=None
    if "--sheet" in sys.argv:
        i=sys.argv.index("--sheet"); sheet=([float(x) for x in sys.argv[i+1].split(",")],sys.argv[i+2])
    cfg=json.load(open(cfg_path)); base_dir=os.path.dirname(os.path.abspath(cfg_path))
    load_elements(cfg,base_dir)
    work=tempfile.mkdtemp(prefix="retro-mg-")
    audio_file=cfg.get("audio_file")
    if audio_file: audio_file=os.path.join(base_dir,audio_file)
    voice=[]
    if cfg.get("voice_files") and not no_voice and not audio_file:
        voice=[(os.path.join(base_dir,f),dur_of(os.path.join(base_dir,f))) for f in cfg["voice_files"]]
        print("voice files (named voice):",[round(d,2) for _,d in voice],flush=True)
    elif cfg.get("voice") and not no_voice and not audio_file:
        try:
            voice=make_voice([s["voice"] for s in cfg["scenes"]],cfg["voice"].get("lang","te"),work)
        except Exception as e:
            print("VOICE FAILED, music+SFX only:",e); voice=[]
    gap=cfg.get("gap",0.38); durs=[]
    for i,s in enumerate(cfg["scenes"]):
        d=(voice[i][1]+s.get("pad",gap)) if voice else s.get("dur",4.5)
        durs.append(max(d,s.get("min_dur",2.6)))
    tl=Timeline(cfg,durs); total=tl.total
    print("scene durs",[round(d,2) for d in durs],"total",round(total,2),flush=True)
    if "--chunk" in sys.argv:
        i=sys.argv.index("--chunk"); a,b,raw=int(sys.argv[i+1]),int(sys.argv[i+2]),sys.argv[i+3]
        with open(raw,"wb") as fh:
            for fi in range(a,b): fh.write(tl.frame(fi/FPS,fi).tobytes())
        print("chunk",a,b,"->",raw); return
    if stills:
        os.makedirs(stills,exist_ok=True)
        for i in range(len(durs)):
            t=tl.starts[i]+min(durs[i]-0.4,max(1.4,durs[i]*0.62))
            tl.frame(t,int(t*FPS)).save(os.path.join(stills,f"still{i}.jpg"),quality=88)
        print("stills ->",stills); return
    if sheet:
        times,path=sheet; cols=4; rows=math.ceil(len(times)/cols)
        tw,th=360,640
        sh=Image.new("RGB",(cols*tw,rows*(th+34)),(24,24,24)); d=ImageDraw.Draw(sh)
        for i,t in enumerate(times):
            im=tl.frame(t,int(t*FPS)).resize((tw,th),Image.BILINEAR)
            x,y=(i%cols)*tw,(i//cols)*(th+34)
            sh.paste(im,(x,y+34)); d.text((x+10,y+8),f"{t:.2f}s",font=sans(24),fill=(255,220,150))
        sh.save(path,quality=88); print("sheet ->",path); return
    # audio inputs
    if audio_file:
        inputs=["-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i",audio_file]
        filt=f"[1:a]atrim=0:{total:.3f},alimiter=limit=0.95[aout]"
    else:
        events=[]
        for i,s in enumerate(cfg["scenes"]):
            events.append({"kind":"whoosh","at":max(0,tl.starts[i]-0.08)})
            if s["type"]=="flash": events.append({"kind":"boom","at":tl.starts[i]+2.55})
            if s["type"]=="newspaper":
                events.append({"kind":"paper","at":tl.starts[i]+0.1})
                events.append({"kind":"ticks","at":tl.starts[i]+1.3})
            if s["type"]=="planning": events.append({"kind":"stamp","at":tl.starts[i]+3.4})
            if s["type"] in("hook","finale","power"): events.append({"kind":"pop","at":tl.starts[i]+0.7})
        music,sfx=synth_music_sfx(total,events)
        music_p=os.path.join(work,"music.wav"); sfx_p=os.path.join(work,"sfx.wav")
        write_wav(music_p,music); write_wav(sfx_p,sfx)
        inputs=["-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-",
                "-i",music_p,"-i",sfx_p]
        for f,_ in voice: inputs+=["-i",f]
        parts=["[1:a]volume=0.30[mus]","[2:a]volume=0.8[sfx]"]; labels=["[mus]","[sfx]"]
        for i,(f,_) in enumerate(voice):
            ms=int((tl.starts[i]+0.12)*1000)
            parts.append(f"[{3+i}:a]adelay={ms}:all=1,volume=1.12[v{i}]"); labels.append(f"[v{i}]")
        parts.append("".join(labels)+f"amix=inputs={len(labels)}:normalize=0,"
                     f"loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.95,atrim=0:{total:.3f}[aout]")
        filt=";".join(parts)
    crf=str(cfg.get("crf",19))
    cmd=["ffmpeg","-y","-v","error"]+inputs+[
        "-filter_complex",filt,"-map","0:v","-map","[aout]",
        "-c:v","libx264","-preset","veryfast","-crf",crf,"-pix_fmt","yuv420p",
        "-c:a","aac","-b:a","192k","-t",f"{total:.3f}",out]
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    nframes=int(total*FPS)
    for fi in range(nframes):
        proc.stdin.write(tl.frame(fi/FPS,fi).tobytes())
        if fi%150==0: print("frame",fi,"/",nframes,flush=True)
    proc.stdin.close(); proc.wait()
    if proc.returncode: raise SystemExit("ffmpeg failed")
    print("DONE",out,round(dur_of(out),2),"s")

if __name__=="__main__":
    main()

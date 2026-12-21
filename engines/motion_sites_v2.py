#!/usr/bin/env python3
"""V2 PRO motion-graphics renderer. Original code/layout/assets; patterns only
from public template families. One premium system: near-black / warm paper +
single accent, Inter-Black hero type + InstrumentSerif-Italic accent word,
masked reveals, spring easing, parallax. No site assets used."""
import math, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W,H,FPS=1080,1920,30
import os as _os
FD=_os.path.join(_os.path.dirname(_os.path.dirname(_os.path.abspath(__file__))),"fonts")+_os.sep
BLACK_F=FD+"Inter-Black.ttf"; XB_F=FD+"Inter-ExtraBold.ttf"
BOLD_F=FD+"Inter-Bold.ttf"; MED_F=FD+"Inter-Medium.ttf"
SERIF_F=FD+"InstrumentSerif-Italic.ttf"
RUPEE_F=FD+"NotoSans-ExtraBold.ttf"  # Inter has no ₹ glyph
INK=(18,18,20); PAPER=(244,241,234); DARK=(13,13,16); CARD=(28,28,33)
ACCENT=(255,77,36); GREY=(140,140,148); LGREY=(225,222,214)

def F(p,s): return ImageFont.truetype(p,int(s))
def clamp(x,a=0.0,b=1.0): return max(a,min(b,x))
def seg(t,a,b): return clamp((t-a)/(b-a))
def eo(x): return 1-(1-x)**4                      # ease-out quart
def eio(x): return x*x*(3-2*x)
def spring(x):                                    # damped overshoot, settles 1
    if x<=0: return 0.0
    if x>=1: return 1.0
    return 1-math.exp(-5.5*x)*math.cos(9.0*x)
def lerp(a,b,x): return a+(b-a)*x
def inr(n):                                       # Indian digit grouping
    s=str(int(n))
    if len(s)<=3: return s
    head,tail=s[:-3],s[-3:]; parts=[]
    while len(head)>2: parts.insert(0,head[-2:]); head=head[:-2]
    if head: parts.insert(0,head)
    return ",".join(parts+[tail])

# ---------- text helpers ----------
def tracked_w(d,s,font,tr):
    return sum(d.textlength(c,font=font) for c in s)+tr*max(0,len(s)-1)
def draw_tracked(d,cx,cy,s,font,fill,tr=0):
    x=cx-tracked_w(d,s,font,tr)/2
    for c in s:
        d.text((x,cy),c,font=font,fill=fill,anchor="lm"); x+=d.textlength(c,font=font)+tr
def fit_size(s,path,max_w,start,tr_ratio=0.0):
    size=start; d=ImageDraw.Draw(Image.new("RGBA",(8,8)))
    while size>20:
        f=F(path,size)
        if tracked_w(d,s,f,tr_ratio*size)<=max_w: return size
        size-=6
    return size
def text_layer(s,path,size,fill,tr=0,pad=30):
    f=F(path,size); d0=ImageDraw.Draw(Image.new("RGBA",(8,8)))
    w=int(tracked_w(d0,s,f,tr))+pad*2; h=int(size*1.45)+pad
    img=Image.new("RGBA",(w,h),(0,0,0,0)); d=ImageDraw.Draw(img)
    draw_tracked(d,w/2,h/2,s,f,fill,tr)
    return img
def set_alpha(img,a):
    if a>=0.999: return img
    img=img.copy(); lut=[int(i*a) for i in range(256)]
    img.putalpha(img.getchannel("A").point(lut)); return img
def paste_c(base,layer,cx,cy):
    base.alpha_composite(layer,(int(cx-layer.width/2),int(cy-layer.height/2)))
def paste_reveal(base,layer,cx,cy,prog,slide=70,blur=7):
    """Masked line reveal: rises into its box, blur-to-sharp, fade."""
    if prog<=0: return
    e=eo(clamp(prog)); lay=layer
    if blur and prog<1:
        r=(1-e)*blur
        if r>0.6: lay=lay.filter(ImageFilter.GaussianBlur(r))
    lay=set_alpha(lay,e)
    vh=max(1,int(lay.height*min(1.0,prog*1.25)))
    crop=lay.crop((0,lay.height-vh,lay.width,lay.height))
    base.alpha_composite(crop,(int(cx-lay.width/2),
        int(cy+lay.height/2-vh+(1-e)*slide)))
def paste_spring(base,layer,cx,cy,prog,from_scale=0.72):
    if prog<=0: return
    s=lerp(from_scale,1.0,spring(clamp(prog)))
    lay=layer.resize((max(2,int(layer.width*s)),max(2,int(layer.height*s))),Image.LANCZOS)
    if prog<0.5: lay=lay.filter(ImageFilter.GaussianBlur((0.5-prog)*10))
    paste_c(base,set_alpha(lay,clamp(prog*2.2)),cx,cy)
def micro(base,cx,cy,s,fill,tr=10,size=34,prog=1.0,font=None):
    if prog<=0: return
    lay=text_layer(s,font or XB_F,size,fill+(255,) if len(fill)==3 else fill,tr=tr)
    paste_reveal(base,lay,cx,cy,prog,slide=26,blur=4)

# ---------- backgrounds / finish ----------
def make_bg(top,bottom,glow=None,glow_xy=(0.5,0.62),glow_a=52):
    y=np.linspace(0,1,H)[:,None,None]
    arr=np.array(top)[None,None,:]*(1-y)+np.array(bottom)[None,None,:]*y
    img=Image.fromarray(np.repeat(arr,W,axis=1).astype(np.uint8)).convert("RGBA")
    if glow:
        sw,sh=W//4,H//4; ov=Image.new("RGBA",(sw,sh),(0,0,0,0)); d=ImageDraw.Draw(ov)
        gx,gy=sw*glow_xy[0],sh*glow_xy[1]; r=sw*0.85
        d.ellipse([gx-r,gy-r,gx+r,gy+r],fill=glow+(glow_a,))
        img.alpha_composite(ov.filter(ImageFilter.GaussianBlur(38)).resize((W,H),Image.BILINEAR))
    # vignette
    v=Image.new("L",(W//4,H//4),0); d=ImageDraw.Draw(v)
    d.ellipse([-W*0.30/4,-H*0.22/4,W*1.30/4,H*1.22/4],fill=255)
    v=v.filter(ImageFilter.GaussianBlur(42)).resize((W,H),Image.BILINEAR)
    mask=Image.eval(v,lambda p:64-p*64//255)
    img.paste(Image.new("RGBA",(W,H),(0,0,0,64)),(0,0),mask)
    return img
BG_DARK=make_bg((20,20,24),(10,10,13),glow=ACCENT,glow_xy=(0.5,0.66),glow_a=17)
BG_DARK_C=make_bg((20,20,24),(10,10,13),glow=ACCENT,glow_xy=(0.5,0.64),glow_a=15)
BG_PAPER=make_bg((248,245,238),(238,233,222),glow=ACCENT,glow_xy=(0.82,0.10),glow_a=11)
_rng=np.random.default_rng(7)
GRAINS=[]
for _ in range(4):
    n=_rng.integers(0,255,(H//2,W//2),dtype=np.uint8)
    g=Image.fromarray(n).resize((W,H),Image.NEAREST).convert("RGBA")
    g.putalpha(Image.new("L",(W,H),11)); GRAINS.append(g)
def finish(img,t):
    img.alpha_composite(GRAINS[int(t*FPS)%4]); return img
def shadow_layer(w,h,r=60,alpha=140,blur=34):
    img=Image.new("RGBA",(w+blur*4,h+blur*4),(0,0,0,0)); d=ImageDraw.Draw(img)
    d.rounded_rectangle([blur*2,blur*2,blur*2+w,blur*2+h],radius=r,fill=(0,0,0,alpha))
    return img.filter(ImageFilter.GaussianBlur(blur))

# ---------- A2 phone launch ----------
PW,PH=660,1340
PHONE_SHADOW=shadow_layer(PW,PH,r=76,alpha=170,blur=40)
def bubble(d,x,y,lines,me,prog):
    if prog<=0: return 0
    f=F(MED_F,37); lh=50; tw=max(d.textlength(s,font=f) for s in lines)
    bw=int(tw)+56; bh=lh*len(lines)+40
    s=lerp(0.86,1.0,spring(clamp(prog)))
    lay=Image.new("RGBA",(bw+8,bh+8),(0,0,0,0)); ld=ImageDraw.Draw(lay)
    ld.rounded_rectangle([4,4,bw+4,bh+4],radius=34,
        fill=(INK+(255,) if me else (233,230,222,255)))
    for i,ln in enumerate(lines):
        ld.text((32,22+i*lh),ln,font=f,fill=(PAPER+(255,) if me else INK+(255,)))
    lay=lay.resize((max(2,int(lay.width*s)),max(2,int(lay.height*s))),Image.LANCZOS)
    lay=set_alpha(lay,clamp(prog*2.4))
    bx=x-lay.width if me else x
    return lay,bx,y-lay.height//2,bh
def phone_layer(t):
    img=Image.new("RGBA",(PW,PH),(0,0,0,0)); d=ImageDraw.Draw(img)
    d.rounded_rectangle([0,0,PW-1,PH-1],radius=76,fill=(24,24,28,255),
                        outline=(255,255,255,90),width=2)
    d.rounded_rectangle([14,14,PW-15,PH-15],radius=64,fill=PAPER+(255,))
    d.rounded_rectangle([PW/2-72,34,PW/2+72,62],radius=14,fill=INK+(255,))
    # header
    d.ellipse([48,96,140,188],fill=ACCENT+(255,))
    d.text((94,144),"J",font=F(SERIF_F,62),fill=PAPER+(255,),anchor="mm")
    d.text((164,108),"Julie",font=F(XB_F,44),fill=INK+(255,))
    d.ellipse([166,166,182,182],fill=(46,180,110,255))
    d.text((192,158),"online",font=F(MED_F,30),fill=GREY+(255,))
    d.line([48,216,PW-48,216],fill=LGREY+(255,),width=2)
    items=[(["Naaku oka video","cheyyi, Julie"],True,0.9),
           (["Sare! Edit","chesthunna"],False,2.0),
           (["Music + captions","kuda add cheyyi"],True,3.1)]
    y=262
    for lines,me,at in items:
        bh=50*len(lines)+40
        r=bubble(d,PW-48 if me else 48,y+bh//2,lines,me,seg(t,at,at+0.55))
        if r: img.alpha_composite(r[0],(int(r[1]),int(r[2])))
        y+=bh+30
    # progress card
    pp=seg(t,4.3,4.9)
    if pp>0:
        pct=int(round(100*eio(seg(t,4.6,8.0))))
        cy=y+86; s=lerp(0.9,1.0,spring(pp))
        lay=Image.new("RGBA",(PW-96,172),(0,0,0,0)); ld=ImageDraw.Draw(lay)
        ld.rounded_rectangle([0,0,PW-97,171],radius=34,fill=(255,255,255,255),
                             outline=LGREY+(255,),width=2)
        ld.text((34,30),"RENDERING",font=F(XB_F,30),fill=GREY+(255,))
        ld.text((PW-130,24),f"{pct}%",font=F(XB_F,40),fill=INK+(255,),anchor="rt")
        ld.rounded_rectangle([34,92,PW-130,116],radius=12,fill=LGREY+(255,))
        if pct>0:
            ld.rounded_rectangle([34,92,34+(PW-164)*pct/100,116],radius=12,fill=ACCENT+(255,))
        ld.text((34,128),"edit  •  music  •  captions",font=F(MED_F,28),fill=GREY+(255,))
        lay=lay.resize((int(lay.width*s),int(lay.height*s)),Image.LANCZOS)
        img.alpha_composite(set_alpha(lay,clamp(pp*2.4)),
                            (int(PW/2-lay.width/2),int(cy-lay.height/2)))
        y=cy+86+30
    else:
        y+=202
    r=bubble(d,48,y+45,["Done — post ready"],False,seg(t,8.3,8.85))
    if r: img.alpha_composite(r[0],(int(r[1]),int(r[2])))
    # quick-action chips (fill + realistic UI)
    qa=seg(t,1.2,1.8)
    if qa>0:
        d=ImageDraw.Draw(img); labels=["Video cheyyi","Poster","Reel edit"]
        widths=[212,142,182]; x=48
        for lab,wd in zip(labels,widths):
            lay=Image.new("RGBA",(wd,64),(0,0,0,0)); ld=ImageDraw.Draw(lay)
            ld.rounded_rectangle([1,1,wd-2,62],radius=32,outline=ACCENT+(255,),width=2)
            ld.text((wd/2,34),lab,font=F(BOLD_F,28),fill=ACCENT+(255,),anchor="mm")
            img.alpha_composite(set_alpha(lay,clamp(qa*2.4)),(x,PH-224)); x+=wd+18
    # input bar
    d=ImageDraw.Draw(img)
    d.rounded_rectangle([48,PH-132,PW-156,PH-48],radius=42,fill=(255,255,255,255),
                        outline=LGREY+(255,),width=2)
    d.text((84,PH-106),"Type cheyyi…",font=F(MED_F,34),fill=GREY+(255,))
    d.ellipse([PW-132,PH-132,PW-48,PH-48],fill=ACCENT+(255,))
    d.polygon([(PW-104,PH-112),(PW-104,PH-68),(PW-68,PH-90)],fill=PAPER+(255,))
    return img

def chip_icon(d,cx,cy,kind,col):
    if kind=="edit": d.polygon([(cx-16,cy-22),(cx-16,cy+22),(cx+24,cy)],fill=col)
    elif kind=="music":
        for i,h in enumerate([22,40,30]): d.rounded_rectangle(
            [cx-26+i*22,cy-h//2,cx-14+i*22,cy+h//2],radius=6,fill=col)
    elif kind=="captions":
        for i,w in enumerate([52,36]): d.rounded_rectangle(
            [cx-w//2,cy-16+i*24,cx+w//2,cy-4+i*24],radius=6,fill=col)
    else:
        d.polygon([(cx,cy-26),(cx-20,cy-2),(cx-8,cy-2),(cx-8,cy+26),
                   (cx+8,cy+26),(cx+8,cy-2),(cx+20,cy-2)],fill=col)
CHIPS=[("edit","EDIT",115,860,2.0),("music","MUSIC",965,860,3.0),
       ("captions","CAPTIONS",115,1300,5.0),("post","POST",965,1300,8.4)]
HEAD_A=[("MEET","Julie",0.15,3.2),("IDEA","cheppu",3.2,6.4),("VIDEO","ready",6.4,9.6)]
def scene_a(t):
    img=BG_DARK.copy()
    micro(img,W/2,104,"JULIE  —  AI VIDEO EDITOR",GREY,tr=9,size=32,
          prog=seg(t,0.1,0.7))
    drift=8*math.sin(t*0.9)
    for word,serif,a,b in HEAD_A:
        if a-0.1<=t<b+0.35:
            out=1-seg(t,b-0.05,b+0.3)
            lay=text_layer(word,BLACK_F,fit_size(word,BLACK_F,940,196),PAPER+(255,),tr=-4)
            paste_reveal(img,set_alpha(lay,out),W/2,252+drift,seg(t,a,a+0.65))
            lay2=text_layer(serif,SERIF_F,168,ACCENT+(255,))
            paste_reveal(img,set_alpha(lay2,out),W/2,412+drift,seg(t,a+0.16,a+0.8))
    rise=spring(seg(t,0.45,1.7)); push=1+0.035*eio(seg(t,2,9.4))
    scale=lerp(0.9,1.0,rise)*push
    cx=W/2; cy=lerp(1560,1196,eo(seg(t,0.45,1.7)))+10*math.sin(t*1.25)
    sh=PHONE_SHADOW.resize((int(PHONE_SHADOW.width*scale),int(PHONE_SHADOW.height*scale)),Image.LANCZOS)
    paste_c(img,sh,cx,cy+26)
    ph=phone_layer(t)
    ph=ph.resize((int(PW*scale),int(PH*scale)),Image.LANCZOS)
    tilt=math.sin(t*0.7)*1.4*(1-seg(t,9.2,9.8))
    ph=ph.rotate(tilt,expand=True,resample=Image.BICUBIC)
    paste_c(img,ph,cx,cy)
    for kind,label,x,y,at in CHIPS:
        p=seg(t,at,at+0.6)
        if p<=0: continue
        yy=y+16*math.sin(t*1.7+x)
        s=lerp(0.7,1.0,spring(p)); cw,chh=int(196*s),int(158*s)
        lay=Image.new("RGBA",(cw,chh),(0,0,0,0)); d=ImageDraw.Draw(lay)
        d.rounded_rectangle([1,1,cw-2,chh-2],radius=int(34*s),fill=CARD+(242,),
                            outline=(255,255,255,64),width=2)
        chip_icon(d,cw//2,int(56*s),kind,ACCENT+(255,))
        draw_tracked(d,cw//2,int(122*s),label,F(XB_F,max(10,int(27*s))),
                     PAPER+(255,),tr=3*s)
        paste_c(img,set_alpha(lay,clamp(p*2.4)),x,yy)
    # end card: paper wipe up
    e=eio(seg(t,9.6,10.35))
    if e>0:
        d=ImageDraw.Draw(img); top=H*(1-e)
        d.rectangle([0,top,W,H],fill=PAPER+(255,))
        d.rectangle([0,top,W,top+10],fill=ACCENT+(255,))
        if t>10.15:
            micro(img,W/2,470,"AI VIDEO EDITOR",GREY,tr=12,size=34,prog=seg(t,10.2,10.8))
            paste_reveal(img,text_layer("JULIE",BLACK_F,252,INK+(255,),tr=-6),
                         W/2,760,seg(t,10.3,11.0),slide=90)
            paste_reveal(img,text_layer("idea cheppu, video ready",SERIF_F,96,ACCENT+(255,)),
                         W/2,972,seg(t,10.55,11.2),slide=60)
            p=seg(t,10.9,11.5)
            if p>0:
                s=lerp(0.7,1.0,spring(p))
                lay=Image.new("RGBA",(470,124),(0,0,0,0)); d=ImageDraw.Draw(lay)
                d.rounded_rectangle([0,0,469,123],radius=62,fill=ACCENT+(255,))
                draw_tracked(d,235,64,"₹10  •  ANDARIKI",F(RUPEE_F,46),PAPER+(255,),tr=2)
                lay=lay.resize((int(470*s),int(124*s)),Image.LANCZOS)
                paste_c(img,set_alpha(lay,clamp(p*2.4)),W/2,1175)
            fp=seg(t,11.05,11.6)
            if fp>0:
                labels=["EDIT","MUSIC","CAPTIONS","POST"]; widths=[150,170,240,150]
                x=W/2-(sum(widths)+3*20)/2
                for lab,wd in zip(labels,widths):
                    lay=Image.new("RGBA",(wd,78),(0,0,0,0)); ld=ImageDraw.Draw(lay)
                    ld.rounded_rectangle([1,1,wd-2,76],radius=39,outline=INK+(160,),width=2)
                    draw_tracked(ld,wd/2,41,lab,F(XB_F,30),INK+(255,),tr=3)
                    img.alpha_composite(set_alpha(lay,clamp(fp*2.4)),(int(x),1380)); x+=wd+20
            micro(img,W/2,1720,"EDIT  •  MUSIC  •  CAPTIONS  •  POST",GREY,
                  tr=8,size=30,prog=seg(t,11.1,11.7))
    return finish(img,t)

# ---------- B2 kinetic + data ----------
WORDS=[("IDEA",BLACK_F,INK),("undha?",SERIF_F,ACCENT),("JULIE",BLACK_F,INK),
       ("chestundi",SERIF_F,ACCENT),("VIDEO",BLACK_F,INK),("ready!",SERIF_F,ACCENT)]
def b_kinetic(t):
    img=BG_PAPER.copy()
    micro(img,W/2,130,"JULIE  —  MOTION",GREY,tr=12,size=34,prog=seg(t,0.05,0.6))
    idx=min(int(t/0.8),5); lt=t-idx*0.8
    word,path,col=WORDS[idx]
    size=fit_size(word,path,950,430 if path==BLACK_F else 400,tr_ratio=-0.02)
    lay=text_layer(word,path,size,col+(255,),tr=-0.02*size)
    paste_spring(img,lay,W/2,880,seg(lt,0,0.42),from_scale=0.78)
    num=text_layer(f"0{idx+1}",BLACK_F,300,(232,228,218,255))
    paste_c(img,num,835,430)
    d=ImageDraw.Draw(img); bw2=560*eo(seg(lt,0.05,0.45))
    if bw2>20: d.rounded_rectangle([W/2-bw2/2,1160,W/2+bw2/2,1178],radius=9,fill=ACCENT+(255,))
    micro(img,W/2,1280,"IDEA CHEPPU  •  VIDEO READY",GREY,tr=8,size=32,prog=seg(lt,0.15,0.6))
    # segment progress (designed, job: shows beat position)
    d=ImageDraw.Draw(img); sw=132; gap=18; x0=W/2-(6*sw+5*gap)/2
    for i in range(6):
        x=x0+i*(sw+gap)
        d.rounded_rectangle([x,1690,x+sw,1704],radius=7,fill=LGREY+(255,))
        if i<idx: d.rounded_rectangle([x,1690,x+sw,1704],radius=7,fill=INK+(255,))
        elif i==idx:
            fw=sw*clamp(lt/0.8)
            if fw>14: d.rounded_rectangle([x,1690,x+fw,1704],radius=7,fill=ACCENT+(255,))
    return img
def b_counter(t):
    lt=t-4.8; img=BG_PAPER.copy()
    micro(img,W/2,270,"FREE TOKENS",GREY,tr=14,size=38,prog=seg(lt,0,0.55))
    n=int(round(1000000*(1-(1-seg(lt,0.25,2.45))**5)))
    s=inr(n); size=fit_size(s,BLACK_F,960,250,tr_ratio=-0.02)
    paste_reveal(img,text_layer(s,BLACK_F,size,INK+(255,),tr=-0.02*size),
                 W/2,520,seg(lt,0.1,0.75),slide=80)
    paste_reveal(img,text_layer("free ga, andariki",SERIF_F,104,ACCENT+(255,)),
                 W/2,735,seg(lt,0.55,1.2),slide=55)
    vals=[("EDIT",40),("MUSIC",65),("VOICE",55),("POST",85),("GROW",100)]
    base=1620; maxh=620; bw=128; gap=52; x0=W/2-(5*bw+4*gap)/2
    d=ImageDraw.Draw(img)
    for i,(lab,v) in enumerate(vals):
        g=spring(seg(lt,0.8+i*0.22,1.9+i*0.22)); bh=maxh*v/100*clamp(g)
        x=x0+i*(bw+gap); col=ACCENT if i==4 else INK
        if bh>8:
            d.rounded_rectangle([x,base-bh,x+bw,base],radius=18,fill=col+(255,))
            d.rectangle([x,base-18,x+bw,base],fill=col+(255,))
        if g>0.55:
            paste_c(img,set_alpha(text_layer(str(v),XB_F,44,col+(255,)),clamp((g-0.55)*3)),
                    x+bw/2,base-bh-52)
            micro(img,x+bw/2,base+58,lab,GREY,tr=4,size=30,prog=seg(lt,1.0+i*0.22,1.6+i*0.22))
    d.line([x0-30,base,x0+5*bw+4*gap+30,base],fill=INK+(255,),width=4)
    return img
def b_chart(t):
    lt=t-8.6; img=BG_PAPER.copy()
    paste_reveal(img,text_layer("ROJU ROJU",BLACK_F,fit_size("ROJU ROJU",BLACK_F,950,210),INK+(255,),tr=-4),
                 W/2,330,seg(lt,0,0.65),slide=80)
    paste_reveal(img,text_layer("growth, automatic",SERIF_F,108,ACCENT+(255,)),
                 W/2,520,seg(lt,0.2,0.85),slide=55)
    pts=[(120,1480),(300,1380),(470,1410),(650,1180),(820,950),(955,790)]
    d=ImageDraw.Draw(img)
    for gy in (1480,1210,940):
        d.line([100,gy,980,gy],fill=LGREY+(255,),width=2)
    prog=eo(seg(lt,0.45,2.1))
    total=sum(math.dist(pts[i],pts[i+1]) for i in range(len(pts)-1))
    drawn=prog*total; acc=0; line=[pts[0]]
    for i in range(len(pts)-1):
        sl=math.dist(pts[i],pts[i+1])
        if drawn<=acc: break
        f=clamp((drawn-acc)/sl)
        line.append((lerp(pts[i][0],pts[i+1][0],f),lerp(pts[i][1],pts[i+1][1],f)))
        acc+=sl
    if len(line)>1:
        area=Image.new("RGBA",(W,H),(0,0,0,0)); ad=ImageDraw.Draw(area)
        ad.polygon(line+[(line[-1][0],1480),(pts[0][0],1480)],fill=ACCENT+(46,))
        img.alpha_composite(area); d=ImageDraw.Draw(img)
        d.line(line,fill=ACCENT+(255,),width=12,joint="curve")
        ex,ey=line[-1]
        d.ellipse([ex-22,ey-22,ex+22,ey+22],fill=PAPER+(255,),outline=INK+(255,),width=8)
    if prog>0.97:
        p=seg(lt,2.15,2.7); s=lerp(0.7,1.0,spring(p))
        lay=Image.new("RGBA",(300,96),(0,0,0,0)); ld=ImageDraw.Draw(lay)
        ld.rounded_rectangle([0,0,299,95],radius=48,fill=INK+(255,))
        draw_tracked(ld,150,50,"POSTS READY",F(XB_F,36),PAPER+(255,),tr=3)
        lay=lay.resize((int(300*s),int(96*s)),Image.LANCZOS)
        paste_c(img,set_alpha(lay,clamp(p*2.4)),800,665)
    micro(img,W/2,1605,"ROJU OKKA VIDEO  •  JULIE THO",GREY,tr=8,size=32,
          prog=seg(lt,1.6,2.2))
    p=seg(lt,2.35,2.95)
    if p>0:
        s=lerp(0.75,1.0,spring(p))
        lay=Image.new("RGBA",(640,128),(0,0,0,0)); ld=ImageDraw.Draw(lay)
        ld.rounded_rectangle([0,0,639,127],radius=64,fill=ACCENT+(255,))
        draw_tracked(ld,320,66,"JULIE THO START CHEYYI",F(XB_F,42),PAPER+(255,),tr=2)
        lay=lay.resize((int(640*s),int(128*s)),Image.LANCZOS)
        paste_c(img,set_alpha(lay,clamp(p*2.4)),W/2,1725)
    return img
def zoom_fade(img,scale,alpha):
    if scale<=1.001 and alpha>=0.999: return img
    nw,nh=int(W*scale),int(H*scale)
    big=img.resize((nw,nh),Image.BILINEAR).crop(
        ((nw-W)//2,(nh-H)//2,(nw-W)//2+W,(nh-H)//2+H))
    return set_alpha(big.convert("RGBA"),alpha)
def scene_b(t):
    if t<4.8: img=b_kinetic(t)
    elif t<8.6:
        img=b_counter(t)
        x=seg(t,4.8,5.15)
        if x<1:
            prev=zoom_fade(b_kinetic(4.79),1+0.07*eo(x),1-eo(x))
            base=zoom_fade(img,lerp(0.97,1.0,eo(x)),1)
            base.alpha_composite(prev); img=base
    else:
        img=b_chart(t)
        x=seg(t,8.6,8.95)
        if x<1:
            prev=zoom_fade(b_counter(8.59),1+0.07*eo(x),1-eo(x))
            base=zoom_fade(img,lerp(0.97,1.0,eo(x)),1)
            base.alpha_composite(prev); img=base
    return finish(img,t)

# ---------- C2 seamless orbit loop ----------
LOOP=[("01","EDIT"),("02","MUSIC"),("03","VOICE"),("04","CAPTIONS"),
      ("05","POST"),("06","CHAT"),("07","DESIGN"),("08","LAUNCH")]
def card_layer(num,label,front):
    cw,chh=300,200
    img=Image.new("RGBA",(cw,chh),(0,0,0,0)); d=ImageDraw.Draw(img)
    if front:
        d.rounded_rectangle([1,1,cw-2,chh-2],radius=40,fill=PAPER+(255,))
        d.text((38,32),num,font=F(XB_F,40),fill=ACCENT+(255,))
        d.line([38,100,cw-38,100],fill=LGREY+(255,),width=3)
        draw_tracked(d,cw/2,156,label,F(XB_F,42),INK+(255,),tr=3)
    else:
        d.rounded_rectangle([1,1,cw-2,chh-2],radius=40,fill=(38,38,44,255),
                            outline=(255,255,255,36),width=2)
        d.text((38,32),num,font=F(XB_F,40),fill=GREY+(255,))
        d.line([38,100,cw-38,100],fill=(70,70,78,255),width=3)
        draw_tracked(d,cw/2,156,label,F(XB_F,42),(205,205,212,255),tr=3)
    return img
CARDS_C=[(card_layer(n,l,True),card_layer(n,l,False)) for n,l in LOOP]
CARD_SHADOW=shadow_layer(300,200,r=40,alpha=150,blur=26)
def scene_c(t,dur=12.0):
    ph=2*math.pi*t/dur
    img=BG_DARK_C.copy(); d=ImageDraw.Draw(img)
    # orbit path (designed guide, headline zone untouched)
    d.ellipse([W/2-375,1240-378,W/2+375,1240+378],outline=(255,255,255,34),width=2)
    micro(img,W/2,126,"AI VIDEO EDITOR",GREY,tr=12,size=34)
    paste_c(img,text_layer("JULIE",BLACK_F,224,PAPER+(255,),tr=-6),W/2,318)
    paste_c(img,text_layer("anni okka app lo",SERIF_F,110,ACCENT+(255,)),W/2,505)
    items=[]
    for i in range(len(LOOP)):
        a=ph+i*2*math.pi/len(LOOP)
        x=W/2+375*math.cos(a); y=1240+378*math.sin(a)
        depth=0.5+0.5*math.sin(a)
        items.append((depth,x,y,i))
    # centre emblem (behind front cards, in front of back cards via sort split)
    def draw_card(depth,x,y,i):
        s=lerp(0.55,0.92,depth)
        lay=CARDS_C[i][0] if depth>0.42 else CARDS_C[i][1]
        lay=lay.resize((int(300*s),int(200*s)),Image.LANCZOS)
        if depth<0.30: lay=lay.filter(ImageFilter.GaussianBlur(2.2))
        elif depth<0.45: lay=lay.filter(ImageFilter.GaussianBlur(1.0))
        lay=set_alpha(lay,lerp(0.72,1.0,depth))
        if depth>0.6:
            sh=CARD_SHADOW.resize((int(CARD_SHADOW.width*s),int(CARD_SHADOW.height*s)),Image.LANCZOS)
            paste_c(img,set_alpha(sh,(depth-0.6)*1.6),x,y+18)
        paste_c(img,lay,x,y)
    for depth,x,y,i in sorted([z for z in items if z[0]<=0.5],key=lambda z:z[0]):
        draw_card(depth,x,y,i)
    pulse=1+0.03*math.sin(2*ph)
    r=int(112*pulse); d=ImageDraw.Draw(img)
    d.ellipse([W/2-r-16,1240-r-16,W/2+r+16,1240+r+16],outline=ACCENT+(90,),width=2)
    d.ellipse([W/2-r,1240-r,W/2+r,1240+r],fill=ACCENT+(255,))
    d.text((W/2,1246),"J",font=F(SERIF_F,int(128*pulse)),fill=PAPER+(255,),anchor="mm")
    for depth,x,y,i in sorted([z for z in items if z[0]>0.5],key=lambda z:z[0]):
        draw_card(depth,x,y,i)
    micro(img,W/2,1818,"IDEA CHEPPU  •  VIDEO READY  •  ₹10",GREY,tr=7,size=32,font=RUPEE_F)
    return finish(img,t)

# ---------- music / SFX ----------
def music(path,dur,root,events,loop=False):
    sr=44100; n=int(sr*dur); x=np.zeros(n); tt=np.arange(n)/sr
    beat=0.4  # 150bpm: word cuts (0.8s) land every 2 beats
    chords=[[1,1.25,1.5],[0.89,1.125,1.335],[1.125,1.41,1.687],[0.75,0.94,1.125]]
    for bar in range(int(dur/(beat*4))+1):
        ch=chords[bar%4]; start=bar*beat*4
        m=(tt>=start)&(tt<start+beat*4)
        if m.any():
            env=np.minimum(1,(tt[m]-start)*5)*np.minimum(1,(start+beat*4-tt[m])*2.5)
            for f in ch:
                x[m]+=0.042*np.sin(2*np.pi*root*f*(tt[m]-start))*env
        for b in range(4):
            i0=int((start+b*beat)*sr)
            if i0>=n: break
            L=min(int(0.2*sr),n-i0); lt=np.arange(L)/sr
            x[i0:i0+L]+=0.46*np.sin(2*np.pi*(105-55*lt)*lt)*np.exp(-lt*15)
            x[i0:i0+L]+=0.15*np.sin(2*np.pi*root/2*ch[0]*lt)*np.exp(-lt*6)
            x[i0:i0+L]+=0.075*np.sin(2*np.pi*root*ch[b%3]*2*lt)*np.exp(-lt*10)
            j=i0+int(beat/2*sr)
            if j<n:
                L2=min(int(0.04*sr),n-j); rng=np.random.default_rng(bar*8+b)
                x[j:j+L2]+=0.055*rng.standard_normal(L2)*np.exp(-np.arange(L2)/sr*110)
    rng=np.random.default_rng(3)
    for at,kind in events:
        i0=int(at*sr)
        if i0>=n: continue
        if kind=="pop":
            L=min(int(0.12*sr),n-i0); lt=np.arange(L)/sr
            x[i0:i0+L]+=0.22*np.sin(2*np.pi*(620-2400*lt)*lt)*np.exp(-lt*34)
        elif kind=="whoosh":
            L=min(int(0.55*sr),n-i0); lt=np.arange(L)/sr
            noise=rng.standard_normal(L)
            k=np.ones(48)/48; sm=np.convolve(noise,k,mode="same")
            x[i0:i0+L]+=0.5*sm*np.sin(np.pi*lt/0.55)**2
        elif kind=="ding":
            L=min(int(0.7*sr),n-i0); lt=np.arange(L)/sr
            x[i0:i0+L]+=0.16*np.sin(2*np.pi*1318*lt)*np.exp(-lt*6)
            x[i0:i0+L]+=0.07*np.sin(2*np.pi*1975*lt)*np.exp(-lt*8)
    x=np.clip(x,-0.92,0.92)
    if not loop:
        fade=int(0.35*sr); x[:fade]*=np.linspace(0,1,fade); x[-fade:]*=np.linspace(1,0,fade)
    with wave.open(path,"wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((x*32767).astype(np.int16).tobytes())

EVENTS={
 "a2":(scene_a,220.0,[(0.15,"whoosh"),(0.9,"pop"),(2.0,"pop"),(3.1,"pop"),
       (3.2,"whoosh"),(4.3,"pop"),(6.4,"whoosh"),(8.3,"ding"),(8.4,"pop"),
       (9.6,"whoosh"),(10.9,"pop")],False),
 "b2":(scene_b,196.0,[(i*0.8,"pop") for i in range(6)]+
       [(4.8,"whoosh"),(7.0,"ding"),(8.6,"whoosh"),(10.75,"ding"),(10.95,"pop")],False),
 "c2":(lambda t:scene_c(t,12.0),246.9,[],True),
}
def render(key,out):
    fn,root,events,loop=EVENTS[key]; dur=12.0; wav=out+".wav"
    music(wav,dur,root,events,loop=loop)
    cmd=["ffmpeg","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),
         "-i","-","-i",wav,"-c:v","libx264","-pix_fmt","yuv420p","-crf","16",
         "-preset","medium","-c:a","aac","-b:a","192k","-shortest",out]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE,stderr=subprocess.DEVNULL)
    for i in range(int(dur*FPS)):
        p.stdin.write(fn(i/FPS).convert("RGB").tobytes())
    p.stdin.close(); p.wait()
    subprocess.run(["rm","-f",wav]); print(out,"rc",p.returncode)

if __name__=="__main__":
    if sys.argv[1]=="still":
        key,t,out=sys.argv[2],float(sys.argv[3]),sys.argv[4]
        EVENTS[key][0](t).convert("RGB").save(out); print(out)
    else:
        render(sys.argv[1],sys.argv[2])

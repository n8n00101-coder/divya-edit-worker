#!/usr/bin/env python3
"""pres3 BEFORE->AFTER transformation slider. AFTER lives LEFT of the divider,
BEFORE right of it; divider sweeps right each beat and exits right = full AFTER.
Same phone geometry both sides so the slice itself is the transformation."""
import math, random
from engines.present5_common import *

TEAL=(0,128,128); TEAL_D=(4,52,58); TEAL_L=(64,224,208)
ORANGE=(255,122,26); YELLOW=(255,196,48); CREAM=(255,248,235)
GREY_BG=(104,107,110); GREY_D=(62,64,67); GREY_L=(168,170,172); PAPER_G=(196,197,196)

BG_BEFORE=make_bg((118,120,122),(74,76,79),glow=(150,150,150),glow_xy=(0.5,0.4),glow_a=10)
BG_AFTER=make_bg((6,84,92),(3,38,48),glow=ORANGE,glow_xy=(0.78,0.16),glow_a=42)

# phone geometry (shared, identical both sides)
PX0,PY0,PX1,PY1=260,330,820,1430
CX=540

_rng=random.Random(42)
CONFETTI=[(_rng.uniform(0,W),_rng.uniform(0,H),_rng.uniform(14,34),
           _rng.choice([ORANGE,YELLOW,TEAL_L,CREAM]),_rng.uniform(0,6.28)) for _ in range(46)]
SPARKS=[(300,470,26),(800,520,32),(268,760,22),(812,900,28),(330,1180,24),
        (786,1240,22),(540,300,20),(700,380,18)]


# --- render-speed caches (identical output) ---
_shadow_cache={}
def paste_shadow(base,cx,cy,w,h,r=40,alpha=110,blur=30,tint=(0,0,0),dy=26):
    alpha=int(round(alpha/10)*10)
    k=(int(w),int(h),r,alpha,blur,tint)
    if k not in _shadow_cache: _shadow_cache[k]=soft_shadow(int(w),int(h),r,alpha,blur,tint)
    sh=_shadow_cache[k]
    base.paste(sh,(int(cx-sh.width/2),int(cy-sh.height/2+dy)),sh)
_text_cache={}
_orig_text_layer=text_layer
def text_layer(s,path,size,fill,tr=0,pad=30):
    k=(s,path,size,fill,tr,pad)
    if k not in _text_cache: _text_cache[k]=_orig_text_layer(s,path,size,fill,tr,pad)
    return _text_cache[k]
_SCENE=None
def video_scene(w,h):
    global _SCENE
    if _SCENE is None:
        sc=Image.new("RGBA",(w,h),(0,0,0,0)); sd=ImageDraw.Draw(sc)
        for i in range(h):
            sd.line([0,i,w,i],fill=mix((38,190,200),(10,110,150),i/h)+(255,))
        sd.ellipse([330,34,424,128],fill=YELLOW+(255,))
        sd.polygon([(0,290),(150,120),(300,290)],fill=(8,92,96,255))
        sd.polygon([(190,290),(360,96),(468,290)],fill=(5,70,78,255))
        sd.rectangle([0,248,w,290],fill=(255,140,40,255))
        sd.polygon([(0,290),(120,238),(300,290)],fill=(230,104,26,255))
        mask=Image.new("L",(w,h),0); md=ImageDraw.Draw(mask)
        md.rounded_rectangle([0,0,w-1,h-1],radius=28,fill=255)
        out=Image.new("RGBA",(w,h),(0,0,0,0)); out.paste(sc,(0,0),mask)
        _SCENE=out
    return _SCENE
_DIVSH=None
def divider_shadow():
    global _DIVSH
    if _DIVSH is None:
        sh=Image.new("RGBA",(62,H),(0,0,0,0)); sd=ImageDraw.Draw(sh)
        for i in range(30):
            sd.line([31-i,0,31-i,H],fill=(0,0,0,int(90*(1-i/30))))
            sd.line([31+i,0,31+i,H],fill=(0,0,0,int(60*(1-i/30))))
        _DIVSH=sh
    return _DIVSH

def star(d,cx,cy,r,col,a=255):
    pts=[]
    for i in range(8):
        ang=i*math.pi/4-math.pi/2; rad=r if i%2==0 else r*0.34
        pts.append((cx+math.cos(ang)*rad,cy+math.sin(ang)*rad))
    d.polygon(pts,fill=col+(a,))

def check(d,cx,cy,s,col,w=7):
    d.line([(cx-s,cy),(cx-s*0.3,cy+s*0.75),(cx+s,cy-s*0.8)],fill=col,width=w,joint="curve")

def dashed_rr(d,box,r,col,width=4,dash=22,gap=14,off=0):
    x0,y0,x1,y1=box
    # straight edges only (corners approximated) - marching ants
    def seg_line(ax,ay,bx,by):
        L=math.hypot(bx-ax,by-ay); s=-off%(dash+gap)
        while s<L:
            e=min(L,s+dash)
            if e>0:
                d.line([ax+(bx-ax)*max(0,s)/L,ay+(by-ay)*max(0,s)/L,
                        ax+(bx-ax)*e/L,ay+(by-ay)*e/L],fill=col,width=width)
            s+=dash+gap
    seg_line(x0+r,y0,x1-r,y0); seg_line(x1,y0+r,x1,y1-r)
    seg_line(x1-r,y1,x0+r,y1); seg_line(x0,y1-r,x0,y0+r)
    for (cx,cy,a0) in [(x0+r,y0+r,180),(x1-r,y0+r,270),(x1-r,y1-r,0),(x0+r,y1-r,90)]:
        d.arc([cx-r,cy-r,cx+r,cy+r],a0,a0+90,fill=col,width=width)

def label_pill(img,side,t,alpha=1.0):
    if alpha<=0: return
    lay=Image.new("RGBA",(210,64),(0,0,0,0)); d=ImageDraw.Draw(lay)
    if side=="after":
        rr(d,[2,2,208,62],31,fill=ORANGE+(255,))
        lay2=text_layer("AFTER",XB_F,30,CREAM+(255,),tr=7)
    else:
        rr(d,[2,2,208,62],31,fill=(52,54,57,235),outline=(190,192,194,255),width=3)
        lay2=text_layer("BEFORE",XB_F,30,(220,221,222,255),tr=5)
    paste_c(lay,lay2,105,32)
    x=52 if side=="after" else W-52-210
    img.alpha_composite(set_alpha(lay,alpha),(x,44))

_ROT=None
def _rot_headline():
    global _ROT
    if _ROT is None:
        _ROT=text_layer("IDEA UNDHA?",BLACK_F,94,(214,215,216,255),tr=1).rotate(2.2,expand=True,resample=Image.BICUBIC)
    return _ROT

def headline(img,after,t):
    if after:
        lay=text_layer("VIDEO READY!",BLACK_F,94,CREAM+(255,),tr=1)
        paste_c(img,lay,CX,192)
        d=ImageDraw.Draw(img)
        rr(d,[CX-338,246,CX+338,258],6,fill=ORANGE+(255,))
        paste_c(img,text_layer("EDIT  •  APP  •  PHONE READY",XB_F,30,TEAL_L+(255,),tr=5),CX,292)
    else:
        jit=math.sin(t*23)*1.2
        lay=_rot_headline()
        paste_c(img,lay,CX+jit,192)
        d=ImageDraw.Draw(img)
        pts=[(CX-320+ i*40,252+math.sin(i*1.7+t*3)*5) for i in range(17)]
        d.line(pts,fill=(150,152,154,255),width=6,joint="curve")
        paste_c(img,text_layer("NO EDIT  •  NO APP  •  BLANK",XB_F,30,(178,180,182,255),tr=5),CX,292)

def phone_base(img,after,t,glow=0.0):
    if after and glow>0:
        paste_shadow(img,CX,(PY0+PY1)//2,PX1-PX0,PY1-PY0,r=64,
                     alpha=int(120*glow*(0.8+0.2*math.sin(t*3.2))),blur=46,tint=ORANGE,dy=0)
    paste_shadow(img,CX,(PY0+PY1)//2,PX1-PX0,PY1-PY0,r=64,alpha=130,blur=34,dy=24)
    d=ImageDraw.Draw(img)
    if after:
        rr(d,[PX0,PY0,PX1,PY1],64,fill=(16,20,24,255),outline=(255,255,255,120),width=3)
        rr(d,[PX0+16,PY0+16,PX1-16,PY1-16],52,fill=CREAM+(255,))
    else:
        rr(d,[PX0,PY0,PX1,PY1],64,fill=(88,90,93,255),outline=(170,172,174,255),width=3)
        rr(d,[PX0+16,PY0+16,PX1-16,PY1-16],52,fill=PAPER_G+(255,))
        for y in range(PY0+90,PY1-40,58):  # ruled notebook lines inside
            d.line([PX0+36,y,PX1-36,y],fill=(176,177,176,255),width=2)
    rr(d,[CX-70,PY0+34,CX+70,PY0+60],13,fill=((16,20,24,255) if after else (110,112,114,255)))

def header(img,after,t):
    d=ImageDraw.Draw(img); cy=PY0+118
    if after:
        d.ellipse([PX0+44,cy-36,PX0+116,cy+36],fill=ORANGE+(255,))
        d.text((PX0+80,cy+2),"J",font=F(SERIF_F,56),fill=CREAM+(255,),anchor="mm")
        d.text((PX0+138,cy-8),"Julie",font=F(XB_F,44),fill=(20,26,30,255),anchor="lm")
        d.ellipse([PX0+140,cy+22,PX0+158,cy+40],fill=(34,197,94,255))
        d.text((PX0+168,cy+30),"online",font=F(MED_F,29),fill=(110,118,122,255),anchor="lm")
    else:
        dashed_rr(d,[PX0+44,cy-36,PX0+116,cy+36],36,(140,142,144,255),width=4,off=t*30)
        d.text((PX0+80,cy+2+math.sin(t*2.4)*3),"?",font=F(XB_F,48),fill=(130,132,134,255),anchor="mm")
        d.text((PX0+138,cy-8),"Julie?",font=F(XB_F,44),fill=(128,130,132,255),anchor="lm")
        d.text((PX0+140,cy+30),"not started…",font=F(MED_F,29),fill=(150,152,154,255),anchor="lm")
    d.line([PX0+44,cy+64,PX1-44,cy+64],fill=((226,220,206,255) if after else (172,173,173,255)),width=3)

def video_frame(img,after,t,beats):
    d=ImageDraw.Draw(img); x0,y0,x1,y1=PX0+44,PY0+205,PX1-44,PY0+495
    if after:
        # colour scene inside rounded clip
        _vs=video_scene(x1-x0,y1-y0); img.paste(_vs,(x0,y0),_vs)
        d=ImageDraw.Draw(img)
        # play button pulse
        pr=52+math.sin(t*3.4)*4
        d.ellipse([CX-pr,(y0+y1)/2-pr-14,CX+pr,(y0+y1)/2+pr-14],fill=(255,255,255,238))
        d.polygon([(CX-16,(y0+y1)/2-40),(CX-16,(y0+y1)/2+12),(CX+30,(y0+y1)/2-14)],fill=ORANGE+(255,))
        # caption pill inside video
        rr(d,[CX-128,y1-78,CX+128,y1-30],24,fill=(8,14,18,215))
        d.text((CX,y1-54),"Video ready!",font=F(BOLD_F,30),fill=CREAM+(255,),anchor="mm")
        # timeline
        prog=(t*0.14)%1.0
        rr(d,[x0+24,y1-18,x1-24,y1-10],4,fill=(255,255,255,120))
        tw=(x1-x0-48)*prog
        if tw>10: rr(d,[x0+24,y1-18,x0+24+tw,y1-10],4,fill=ORANGE+(255,))
        # EDIT chip beat1
        p=eo(seg(t,beats[1]["start"]+0.25,beats[1]["start"]+0.8))
        if p>0:
            chip=Image.new("RGBA",(190,58),(0,0,0,0)); cd=ImageDraw.Draw(chip)
            rr(cd,[2,2,188,56],28,fill=TEAL+(255,))
            cd.text((78,30),"EDIT",font=F(XB_F,32),fill=CREAM+(255,),anchor="mm")
            check(cd,140,30,15,CREAM+(255,),w=7)
            paste_spring(img,chip,x1-108,y0+44,p)
    else:
        rr(d,[x0,y0,x1,y1],28,fill=(208,209,208,255))
        dashed_rr(d,[x0,y0,x1,y1],28,(138,140,142,255),width=5,off=t*36)
        d.ellipse([x0+330,y0+34,x0+424,y0+128],outline=(150,152,154,255),width=5)
        d.line([(x0+10,y1-16),(x0+150,y0+120),(x0+300,y1-16)],fill=(150,152,154,255),width=5,joint="curve")
        d.line([(x0+200,y1-16),(x0+360,y0+96),(x0+458,y1-16)],fill=(160,162,164,255),width=5,joint="curve")
        d.ellipse([CX-52,(y0+y1)/2-66,CX+52,(y0+y1)/2+38],outline=(150,152,154,255),width=5)
        d.polygon([(CX-16,(y0+y1)/2-40),(CX-16,(y0+y1)/2+12),(CX+30,(y0+y1)/2-14)],
                  outline=(150,152,154,255),width=5)
        d.text((CX,y1-52),"no video yet",font=F(MED_F,32),fill=(140,142,144,255),anchor="mm")

def chat_and_tiles(img,after,t,beats):
    d=ImageDraw.Draw(img)
    # chat bubble
    by=PY0+545
    if after:
        rr(d,[PX0+44,by,PX0+44+330,by+76],30,fill=(232,246,244,255))
        d.text((PX0+76,by+38),"Julie ki cheppu",font=F(BOLD_F,33),fill=(16,60,64,255),anchor="lm")
        check(d,PX1-92,by+38,14,TEAL+(255,),w=6); check(d,PX1-66,by+38,14,TEAL+(255,),w=6)
    else:
        dashed_rr(d,[PX0+44,by,PX0+44+330,by+76],30,(150,152,154,255),width=4,off=t*30)
        for i,wd in enumerate([230,150]):
            rr(d,[PX0+76,by+20+i*28,PX0+76+wd,by+34+i*28],7,fill=(178,179,179,255))
    # app tiles
    ty=PY0+660; tw,th,gap=146,150,22; tx0=CX-(tw*3+gap*2)//2
    tiles=[("VIDEO",ORANGE),("APP",TEAL),("SHOP",(124,58,237))]
    for i,(name,col) in enumerate(tiles):
        x=tx0+i*(tw+gap)
        if after:
            p=spring(seg(t,beats[2]["start"]+0.15+i*0.22,beats[2]["start"]+0.85+i*0.22))
            if p<=0: continue
            bob=math.sin(t*2.2+i*1.3)*3
            lay=Image.new("RGBA",(tw,th),(0,0,0,0)); ld=ImageDraw.Draw(lay)
            rr(ld,[0,0,tw-1,th-1],30,fill=col+(255,))
            if i==0: ld.polygon([(56,34),(56,86),(102,60)],fill=CREAM+(255,))
            elif i==1:
                for gx in (40,78):
                    for gy in (32,68): rr(ld,[gx,gy,gx+30,gy+30],8,fill=CREAM+(255,))
            else:
                rr(ld,[42,48,104,102],10,fill=CREAM+(255,))
                ld.arc([54,26,92,64],180,360,fill=CREAM+(255,),width=8)
            ld.text((tw/2,122),name,font=F(XB_F,27),fill=CREAM+(255,),anchor="mm")
            s=lerp(0.7,1.0,p)
            lay=lay.resize((max(2,int(tw*s)),max(2,int(th*s))),Image.LANCZOS)
            paste_c(img,set_alpha(lay,clamp(p*2)),x+tw/2,ty+th/2+(1-p)*46+bob)
        else:
            dashed_rr(d,[x,ty,x+tw,ty+th],30,(150,152,154,255),width=4,off=t*30+i*10)
            d.text((x+tw/2,ty+62),"?",font=F(XB_F,52),fill=(152,154,156,255),anchor="mm")
            d.text((x+tw/2,ty+122),name.lower()+"?",font=F(BOLD_F,26),fill=(152,154,156,255),anchor="mm")
    # build bar
    yy=PY0+862
    if after:
        d.text((PX0+44,yy),"APP BUILD",font=F(XB_F,28),fill=(20,26,30,255),anchor="lm")
        p=eo(seg(t,beats[2]["start"]+0.3,beats[2]["start"]+1.25))
        pct=int(p*100)
        d.text((PX1-44,yy),f"{pct}%",font=F(XB_F,30),fill=TEAL+(255,),anchor="rm")
        rr(d,[PX0+44,yy+26,PX1-44,yy+48],11,fill=(230,224,208,255))
        if (PX1-PX0-88)*p>24: rr(d,[PX0+44,yy+26,PX0+44+(PX1-PX0-88)*p,yy+48],11,fill=TEAL+(255,))
    else:
        d.text((PX0+44,yy),"app build",font=F(XB_F,28),fill=(140,142,144,255),anchor="lm")
        d.text((PX1-44,yy),"— %",font=F(XB_F,30),fill=(150,152,154,255),anchor="rm")
        rr(d,[PX0+44,yy+26,PX1-44,yy+48],11,fill=(182,183,183,255))
    # phone-chaalu chip / technical chip
    cy=PY0+968
    if after:
        p=spring(seg(t,beats[3]["start"]+0.3,beats[3]["start"]+1.0))
        if p>0:
            chip=Image.new("RGBA",(452,84),(0,0,0,0)); cd=ImageDraw.Draw(chip)
            rr(cd,[2,2,450,82],41,fill=TEAL_D+(255,))
            cd.text((212,44),"nee phone chaalu",font=F(XB_F,36),fill=CREAM+(255,),anchor="mm")
            check(cd,402,44,16,CREAM+(255,),w=8)
            paste_spring(img,chip,CX,cy,p)
    else:
        rr(d,[CX-226,cy-42,CX+226,cy+42],41,outline=(150,152,154,255),width=4)
        d.text((CX,cy),"technical knowledge?",font=F(BOLD_F,34),fill=(140,142,144,255),anchor="mm")
        d.line([CX-200,cy+26,CX+200,cy-26],fill=(150,152,154,255),width=6)
    # input bar
    iy=PY1-86
    if after:
        rr(d,[PX0+44,iy,PX1-44,iy+58],29,fill=(240,236,226,255),outline=(220,214,198,255),width=2)
        d.text((PX0+76,iy+29),"Message Julie…",font=F(MED_F,30),fill=(140,146,150,255),anchor="lm")
        d.ellipse([PX1-108,iy+7,PX1-64,iy+51],fill=ORANGE+(255,))
        d.polygon([(PX1-94,iy+18),(PX1-94,iy+40),(PX1-76,iy+29)],fill=CREAM+(255,))
    else:
        dashed_rr(d,[PX0+44,iy,PX1-44,iy+58],29,(160,162,164,255),width=3,off=t*26)

def badge(img,t,beats):
    p=spring(seg(t,beats[4]["start"]+0.25,beats[4]["start"]+0.95))
    if p<=0: return
    r=84; lay=Image.new("RGBA",(r*2+36,r*2+36),(0,0,0,0)); d=ImageDraw.Draw(lay)
    c=r+18
    for i in range(24):  # dotted ring, slow rotate
        a=i*math.pi/12+t*0.5
        d.ellipse([c+math.cos(a)*(r+8)-5,c+math.sin(a)*(r+8)-5,
                   c+math.cos(a)*(r+8)+5,c+math.sin(a)*(r+8)+5],fill=YELLOW+(255,))
    d.ellipse([c-r,c-r,c+r,c+r],fill=ORANGE+(255,),outline=CREAM+(255,),width=7)
    d.text((c,c-20),"₹10",font=F(RUPEE_F,66),fill=CREAM+(255,),anchor="mm")
    d.text((c,c+38),"kevalam",font=F(BOLD_F,27),fill=CREAM+(255,),anchor="mm")
    paste_spring(img,lay,850,404,p,from_scale=0.4)

def counter(img,after,t,beats):
    d=ImageDraw.Draw(img)
    if after:
        if t<beats[4]["start"]+0.15: return
        p=eo(seg(t,beats[4]["start"]+0.45,beats[4]["start"]+2.15))
        n=int(1000000*p)
        fade=eo(seg(t,beats[4]["start"]+0.15,beats[4]["start"]+0.55))*(1-eo(seg(t,beats[5]["start"]+0.55,beats[5]["start"]+0.95)))
        if fade<=0: return
        lay=text_layer(inr(n),BLACK_F,88,YELLOW+(255,),tr=1)
        paste_c(img,set_alpha(lay,fade),CX,1508)
        paste_c(img,set_alpha(text_layer("FREE TOKENS",XB_F,34,TEAL_L+(255,),tr=12),fade),CX,1582)
    else:
        lay=text_layer("0",BLACK_F,88,(172,174,176,255))
        paste_c(img,lay,CX,1508)
        paste_c(img,text_layer("FREE TOKENS",XB_F,34,(166,168,170,255),tr=12),CX,1582)

def meter(img,after,t,beats):
    fade=1-eo(seg(t,beats[4]["start"]+0.05,beats[4]["start"]+0.45))
    if fade<=0: return
    lay=Image.new("RGBA",(W,190),(0,0,0,0)); d=ImageDraw.Draw(lay)
    x0,x1,y=260,820,86
    if after:
        dx=clamp(divider_x(t,beats),194,W)
        pct=int(clamp((dx-194)/(W-194))*100)
        d.text((CX,34),"TRANSFORMATION",font=F(XB_F,34),fill=CREAM+(255,),anchor="mm")
        rr(d,[x0,y,x1,y+30],15,fill=(255,255,255,60))
        fw=clamp(dx-x0,0,x1-x0)
        if fw>32: rr(d,[x0,y,x0+fw,y+30],15,fill=ORANGE+(255,))
        for i,lab in enumerate(["VIDEO","EDIT","APP","PHONE","₹10"]):
            d.text((x0+56+i*112,y+62),lab,font=F(RUPEE_F if i==4 else BOLD_F,25),
                   fill=(TEAL_L if dx>x0+56+i*112 else (150,190,190))+(255,),anchor="mm")
    else:
        d.text((CX,34),"TRANSFORMATION",font=F(XB_F,34),fill=(178,180,182,255),anchor="mm")
        rr(d,[x0,y,x1,y+30],15,fill=(150,152,154,120))
        for i,lab in enumerate(["VIDEO","EDIT","APP","PHONE","₹10"]):
            d.text((x0+56+i*112,y+62),lab,font=F(RUPEE_F if i==4 else BOLD_F,25),fill=(166,168,170,255),anchor="mm")
    lay=set_alpha(lay,fade); img.paste(lay,(0,1446),lay)

def before_layer(t,beats):
    img=BG_BEFORE.copy(); d=ImageDraw.Draw(img)
    for y in range(70,H,64):  # notebook rules
        d.line([0,y,W,y],fill=(128,130,132,90),width=2)
    d.line([92,0,92,H],fill=(140,128,128,110),width=3)
    # faint scribble doodles
    for (x,y,s) in [(150,1240,1),(940,1180,-1),(170,560,1),(930,620,-1)]:
        pts=[(x+math.cos(a)*46*s,y+math.sin(a*2+t)*16) for a in [i*0.5 for i in range(13)]]
        d.line(pts,fill=(138,140,142,160),width=5,joint="curve")
    headline(img,False,t)
    phone_base(img,False,t); header(img,False,t); video_frame(img,False,t,beats)
    chat_and_tiles(img,False,t,beats); meter(img,False,t,beats)
    # BEFORE label fades as divider approaches it (never half-cut at rest)
    a=1-eo(seg(t,beats[3]["start"]+0.05,beats[3]["start"]+0.45))
    label_pill(img,"before",t,alpha=a)
    # flicker carried by grain (finish) + headline jitter + marching dashes
    return img

def after_layer(t,beats):
    img=BG_AFTER.copy(); d=ImageDraw.Draw(img)
    # sun rays top-right + confetti drift
    for i in range(12):
        a=i*math.pi/6+t*0.05
        d.line([W-90+math.cos(a)*120,120+math.sin(a)*120,
                W-90+math.cos(a)*190,120+math.sin(a)*190],fill=(255,170,60,90),width=10)
    for (x,y,s,col,ph) in CONFETTI:
        yy=(y+t*36)%(H+60)-30; xx=x+math.sin(t*1.4+ph)*16
        if -20<yy<H: d.rectangle([xx,yy,xx+s,yy+s*0.42],fill=col+(150,))
    headline(img,True,t)
    glow=eo(seg(t,beats[3]["start"],beats[3]["start"]+0.9))
    phone_base(img,True,t,glow=glow); header(img,True,t); video_frame(img,True,t,beats)
    chat_and_tiles(img,True,t,beats); meter(img,True,t,beats); counter(img,True,t,beats)
    badge(img,t,beats)
    # sparkles: polish burst beat1 onward, twinkle
    sp=eo(seg(t,beats[1]["start"]+0.2,beats[1]["start"]+0.9))
    if sp>0:
        for i,(x,y,r) in enumerate(SPARKS):
            tw=0.55+0.45*math.sin(t*4.2+i*1.7)
            star(d,x,y+math.sin(t*2+i)*6,r*sp*tw,YELLOW if i%2 else CREAM,
                 a=int(235*sp*tw))
    label_pill(img,"after",t,alpha=eo(seg(t,0.55,0.9)))
    return img

TARGETS=[462,624,762,884,984,1230]
def divider_x(t,beats):
    x=194.0  # ~18% : mostly BEFORE
    for i,b in enumerate(beats):
        dur=1.05 if i==5 else 0.9
        p=seg(t,b["start"]+0.12,b["start"]+0.12+dur)
        if p>0:
            c1=1.25  # easeOutBack: eased sweep, slight bounce past target
            e=1+(c1+1)*(p-1)**3+c1*(p-1)**2
            prev=194.0 if i==0 else TARGETS[i-1]
            x=lerp(prev,TARGETS[i],e)
        if t<b["start"]: break
    drift=math.sin(t*1.7)*5 if t<beats[5]["start"] else 0
    return x+drift

def scene(t,beats,total):
    before=before_layer(t,beats)
    after=after_layer(t,beats)
    dx=int(clamp(divider_x(t,beats),0,W))
    img=before
    if dx>0:
        img.paste(after.crop((0,0,dx,H)),(0,0))
    # divider shadow + line + handle
    raw_dx=divider_x(t,beats)
    if raw_dx<W+70:
        _ds=divider_shadow(); img.paste(_ds,(int(raw_dx)-31,0),_ds)
        d=ImageDraw.Draw(img)
        d.line([raw_dx,0,raw_dx,H],fill=CREAM+(255,),width=7)
        hy=880+math.sin(t*1.9)*10
        pulse=1+0.05*math.sin(t*3.6)
        r=50*pulse
        d.ellipse([raw_dx-r+4,hy-r+10,raw_dx+r+4,hy+r+10],fill=(0,0,0,110))
        d.ellipse([raw_dx-r,hy-r,raw_dx+r,hy+r],fill=CREAM+(255,),outline=ORANGE+(255,),width=7)
        d.polygon([(raw_dx-34,hy),(raw_dx-10,hy-17),(raw_dx-10,hy+17)],fill=TEAL+(255,))
        d.polygon([(raw_dx+34,hy),(raw_dx+10,hy-17),(raw_dx+10,hy+17)],fill=ORANGE+(255,))
    # end card (after divider exits)
    p=spring(seg(t,beats[5]["start"]+0.75,beats[5]["start"]+1.45))
    if p>0:
        lay=Image.new("RGBA",(860,300),(0,0,0,0))
        a=text_layer("JULIE",BLACK_F,128,CREAM+(255,),tr=4)
        b=text_layer("ready!",SERIF_F,118,YELLOW+(255,))
        paste_c(lay,a,300,120); paste_c(lay,b,640,128)
        c=text_layer("ippude start cheyu",BOLD_F,40,TEAL_L+(255,),tr=3)
        paste_c(lay,c,430,248)
        paste_spring(img,lay,CX,1522,p,from_scale=0.6)
        d=ImageDraw.Draw(img)
        for i,(x,y,r) in enumerate(SPARKS):
            tw=0.6+0.4*math.sin(t*5+i*2.1)
            star(d,x,y-120,r*1.25*p*tw,YELLOW if i%2 else ORANGE,a=int(240*p*tw))
    return img

if __name__=="__main__":
    cli(scene,"pres3-beforeafter",293.7,caption_y=1760,dark_pill=True,accent=(255,170,60))

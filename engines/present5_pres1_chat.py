#!/usr/bin/env python3
"""pres1 CHAT STORY: full-screen phone chat drives the whole story.
User types, Julie typing-dots, replies with video/app/price cards in-chat,
chat auto-scrolls. Warm cream wallpaper, ink user bubbles, white Julie
bubbles, orange accent. Caption pill zone (~1790) kept empty."""
import math
from engines.present5_common import *
from PIL import Image, ImageDraw, ImageFilter

CREAM=(246,239,226); WALL=(242,232,214); INK=(30,27,24); WHITE=(255,255,255)
ORANGE=(244,102,32); ORANGE2=(255,150,64); PINK=(232,72,110); YEL=(255,196,64)
GREY=(122,113,99); LGREY2=(228,218,200); GREEN=(34,178,92); BROWN=(92,78,62)
MARG=56; AV_X=56; J_X=148            # Julie content left edge (avatar column)
VIEW_BOT=1600; TOP0=232
_d0=ImageDraw.Draw(Image.new("RGBA",(8,8)))
def tw(s,f): return _d0.textlength(s,font=f)

# ---------------- background (cached) ----------------
_BG=None
def bg():
    global _BG
    if _BG is not None: return _BG.copy()
    img=make_bg((248,242,230),(238,226,203))
    d=ImageDraw.Draw(img)
    for gy in range(230,1600,92):                      # subtle wallpaper dots
        off=46 if (gy//92)%2 else 0
        for gx in range(40+off,W,92):
            d.ellipse([gx-4,gy-4,gx+4,gy+4],fill=(214,198,170,90))
    for (cx,cy,r) in [(980,420,210),(-60,1180,260),(1020,1420,170)]:
        d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=(222,206,180,70),width=3)
    _BG=img; return img.copy()

_grad_cache={}
def grad(w,h,top,bot):
    k=(w,h,top,bot)
    if k not in _grad_cache:
        g=Image.new("RGBA",(1,h))
        for y in range(h):
            g.putpixel((0,y),mix(top,bot,y/max(1,h-1))+(255,))
        _grad_cache[k]=g.resize((w,h))
    return _grad_cache[k].copy()

def rrect_img(w,h,r,top,bot=None):
    img=grad(w,h,top,bot or top)
    m=Image.new("L",(w,h),0); ImageDraw.Draw(m).rounded_rectangle([0,0,w-1,h-1],radius=r,fill=255)
    img.putalpha(m); return img

PAD=36
_sh_cache={}
_dyn={}
def layer(w,h,draw,shadow_a=95,r=36):
    img=Image.new("RGBA",(w+PAD*2,h+PAD*2),(0,0,0,0))
    k=(w,h,r,shadow_a)
    if k not in _sh_cache: _sh_cache[k]=soft_shadow(w,h,r,shadow_a,26)
    sh=_sh_cache[k]; img.alpha_composite(sh,(PAD-(sh.width-w)//2,PAD-(sh.height-h)//2+14))
    draw(ImageDraw.Draw(img),img,PAD,PAD)
    return img

def paste_pop(base,lay,x,y,appear,t,anchor="bl"):
    """lay content box top-left at (x,y); pop-scale anchored at corner."""
    p=seg(t,appear,appear+0.45)
    if p<=0: return
    if p>=1:
        base.alpha_composite(lay,(int(x-PAD),int(y-PAD))); return
    s=0.80+0.20*spring(p); a=clamp(p*2.4)
    nw,nh=max(2,int(lay.width*s)),max(2,int(lay.height*s))
    small=set_alpha(lay.resize((nw,nh),Image.LANCZOS),a)
    cw,ch=lay.width-PAD*2,lay.height-PAD*2
    if anchor=="bl":   ax,ay=x,y+ch
    elif anchor=="br": ax,ay=x+cw,y+ch
    else:              ax,ay=x+cw/2,y+ch/2
    # anchor point inside scaled layer
    fx=(ax-(x-PAD))/lay.width; fy=(ay-(y-PAD))/lay.height
    base.alpha_composite(small,(int(ax-fx*nw),int(ay-fy*nh+(1-eo(p))*36)))

# ---------------- message definitions ----------------
# kind, side, appear, typing_start(or None), payload
MSG=[
 ("date","c",0.0,None,"Today"),
 ("jtext","l",0.05,None,["Hi! Nenu Julie."]),
 ("user","r",0.30,None,["Idea undha?"]),
 ("video1","l",0.95,0.62,None),
 ("user","r",2.00,None,["Julie ki cheppu,","edit cheyu"]),
 ("video2","l",2.78,2.34,None),
 ("user","r",4.02,None,["App kuda kavali"]),
 ("app","l",4.58,4.18,None),
 ("user","r",5.52,None,["Naaku technical","knowledge ledhu"]),
 ("phone","l",6.48,6.02,None),
 ("user","r",7.80,None,["Price entha?"]),
 ("price","l",8.78,8.32,None),
 ("user","r",10.45,None,["Ippude start chestha!"]),
 ("final","l",11.08,10.72,None),
]
CARD_W=742
def msg_size(m):
    kind,side,ap,ty,pay=m
    if kind=="date": return 220,62
    if kind in ("user","jtext"):
        f=F(MED_F,47); w=int(max(tw(s,f) for s in pay))+76
        return max(w,300), 34+len(pay)*60+44
    if kind=="video1": return CARD_W,548
    if kind=="video2": return CARD_W,572
    if kind=="app":    return CARD_W,648
    if kind=="phone":  return CARD_W,286
    if kind=="price":  return CARD_W,492
    if kind=="final":  return 800,528
    return CARD_W,300

LAYOUT=[]; _y=TOP0
for m in MSG:
    w,h=msg_size(m)
    LAYOUT.append((m,_y,w,h)); _y+=h+32
TOTAL_H=_y

def desired(bottom): return max(0.0,bottom+38-VIEW_BOT)
EVENTS=[]
for (m,y,w,h) in LAYOUT:
    if m[3] is not None: EVENTS.append((m[3],desired(y+88)))
    EVENTS.append((m[2],desired(y+h)))
EVENTS.sort()
def scroll(t):
    s=0.0; prev=0.0
    for (et,d) in EVENTS:
        s+=(d-prev)*eio(seg(t,et,et+0.55)); prev=d
    return s

TIMES=["9:41","9:41","9:41","9:41","9:42","9:42","9:42","9:43","9:43","9:43","9:44","9:44","9:44","9:45"]
def meta(d,x,y,w,idx,me):
    f=F(MED_F,30); s=TIMES[idx]; col=(200,192,178,255) if me else GREY+(255,)
    tx=x+w-34-(56 if me else 0)
    d.text((tx,y),s,font=f,fill=col,anchor="rm")
    if me:  # read ticks
        for dx in (0,20):
            bx=x+w-44+dx
            d.line([bx-14,y+2,bx-4,y+11,bx+13,y-11],fill=ORANGE2+(255,),width=5,joint="curve")

def avatar(d,cx,cy,r):
    d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=ORANGE+(255,))
    d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=(255,255,255,255),width=4)
    d.text((cx,cy+2),"J",font=F(BLACK_F,int(r*1.05)),fill=WHITE+(255,),anchor="mm")

# ---------------- bubble / card painters ----------------
_cache={}
def user_layer(idx,m,w,h):
    if idx in _cache: return _cache[idx]
    lines=m[4]
    def draw(d,img,ox,oy):
        rr(d,[ox,oy,ox+w,oy+h],36,fill=INK+(255,))
        d.polygon([(ox+w-8,oy+h-34),(ox+w+16,oy+h-4),(ox+w-44,oy+h-4)],fill=INK+(255,))
        f=F(MED_F,47)
        for i,s in enumerate(lines):
            d.text((ox+38,oy+34+i*60+24),s,font=f,fill=WHITE+(255,),anchor="lm")
        meta(d,ox,oy+h-34,w,idx,True)
    lay=layer(w,h,draw,shadow_a=110); _cache[idx]=lay; return lay

def date_layer(idx,m,w,h):
    if idx in _cache: return _cache[idx]
    def draw(d,img,ox,oy):
        rr(d,[ox,oy,ox+w,oy+h],31,fill=(226,214,192,235))
        d.text((ox+w/2,oy+h/2+1),"Today",font=F(BOLD_F,34),fill=BROWN+(255,),anchor="mm")
    lay=layer(w,h,draw,shadow_a=40,r=31); _cache[idx]=lay; return lay

def card_base(d,img,ox,oy,w,h,fill=WHITE):
    rr(d,[ox,oy,ox+w,oy+h],38,fill=fill+(255,))
    d.polygon([(ox+10,oy+h-34),(ox-14,oy+h-4),(ox+48,oy+h-4)],fill=fill+(255,))

def play_btn(d,cx,cy,r,t,appear):
    pulse=1+0.07*math.sin((t-appear)*4.2)
    rr_=r*pulse
    d.ellipse([cx-rr_-14,cy-rr_-14,cx+rr_+14,cy+rr_+14],fill=(255,255,255,70))
    d.ellipse([cx-rr_,cy-rr_,cx+rr_,cy+rr_],fill=WHITE+(255,))
    d.polygon([(cx-rr_*0.34,cy-rr_*0.48),(cx-rr_*0.34,cy+rr_*0.48),(cx+rr_*0.55,cy)],fill=ORANGE+(255,))

def progress(d,x,y,w,frac,label):
    rr(d,[x,y,x+w,y+14],7,fill=(232,224,208,255))
    if frac>0.01: rr(d,[x,y,x+max(14,w*frac),y+14],7,fill=ORANGE+(255,))
    d.text((x+w,y-16),label,font=F(BOLD_F,30),fill=GREY+(255,),anchor="rm")

def video1_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h)
        tx,ty,tw_,th=ox+24,oy+24,w-48,330
        thumb=rrect_img(tw_,th,28,(255,150,64),(232,72,110))
        td=ImageDraw.Draw(thumb)
        td.ellipse([tw_-300,44,tw_-150,194],fill=(255,222,140,255))       # sun
        td.polygon([(0,th),(210,150),(420,th)],fill=(70,42,66,255))      # hills
        td.polygon([(300,th),(520,120),(tw_,th)],fill=(44,30,52,255))
        for (bx,by) in [(120,80),(190,58),(86,120)]:
            td.arc([bx-22,by-12,bx+22,by+16],200,340,fill=(60,34,54,255),width=5)
        img.alpha_composite(thumb,(tx,ty)); d=ImageDraw.Draw(img)
        rr(d,[tx+22,ty+22,tx+168,ty+74],26,fill=(20,16,20,190))
        d.text((tx+95,ty+49),"0:30",font=F(BOLD_F,32),fill=WHITE+(255,),anchor="mm")
        play_btn(d,tx+tw_/2,ty+th/2,58,t,ap)
        d.text((ox+36,oy+398),"Video ready!",font=F(XB_F,56),fill=INK+(255,),anchor="lm")
        d.text((ox+36,oy+452),"Nee idea, full edit",font=F(MED_F,38),fill=GREY+(255,),anchor="lm")
        progress(d,ox+36,oy+h-44,w-72,eo(seg(local,0.25,2.6)),"HD")
    return layer(w,h,draw)

def video2_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h)
        tx,ty,tw_,th=ox+24,oy+24,w-48,354
        thumb=rrect_img(tw_,th,28,(52,46,58),(24,22,30))
        td=ImageDraw.Draw(thumb)
        td.ellipse([tw_/2-168,-96,tw_/2+168,240],fill=(96,58,48,255))
        td.ellipse([tw_/2-60,84,tw_/2+60,204],fill=(255,205,160,255))    # head
        td.pieslice([tw_/2-62,76,tw_/2+62,196],180,360,fill=(44,32,28,255))  # hair
        td.pieslice([tw_/2-130,196,tw_/2+130,420],180,360,fill=(244,102,32,255))  # shoulders
        rr(td,[22,22,216,74],26,fill=ORANGE+(255,))
        td.text((119,49),"EDITED",font=F(XB_F,32),fill=WHITE+(255,),anchor="mm")
        # caption strip, words highlight in sequence
        words=["Julie","ki","cheppu"]; f=F(XB_F,40)
        ww=[tw(s,f) for s in words]; tot=sum(ww)+36
        rr(td,[(tw_-tot)/2-26,th-92,(tw_+tot)/2+26,th-24],30,fill=(10,10,12,215))
        active=int(local*1.6)%3; x=(tw_-tot)/2
        for i,s in enumerate(words):
            td.text((x,th-58),s,font=f,fill=(ORANGE2 if i==active else WHITE)+(255,),anchor="lm")
            x+=ww[i]+18
        img.alpha_composite(thumb,(tx,ty)); d=ImageDraw.Draw(img)
        play_btn(d,tx+tw_-92,ty+92,44,t,ap)
        d.text((ox+36,oy+422),"Edit ready!",font=F(XB_F,56),fill=INK+(255,),anchor="lm")
        d.text((ox+36,oy+476),"Captions  •  Music  •  Full HD",font=F(MED_F,38),fill=GREY+(255,),anchor="lm")
        progress(d,ox+36,oy+h-44,w-72,eo(seg(local,0.25,2.2)),"HD")
    return layer(w,h,draw)

def app_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h)
        px,py,pw,ph=ox+24,oy+24,w-48,402
        rr(d,[px,py,px+pw,py+ph],30,fill=(250,245,234,255),outline=LGREY2+(255,),width=3)
        d.ellipse([px+28,py+26,px+82,py+80],fill=ORANGE+(255,))
        d.text((px+55,py+54),"N",font=F(BLACK_F,36),fill=WHITE+(255,),anchor="mm")
        d.text((px+100,py+54),"Nee App",font=F(XB_F,42),fill=INK+(255,),anchor="lm")
        rr(d,[px+28,py+102,px+pw-28,py+162],30,fill=WHITE+(255,),outline=LGREY2+(255,),width=3)
        d.ellipse([px+52,py+120,px+78,py+146],outline=GREY+(255,),width=5)
        d.line([px+74,py+142,px+90,py+156],fill=GREY+(255,),width=5)
        d.text((px+108,py+133),"Search...",font=F(MED_F,36),fill=GREY+(255,),anchor="lm")
        tiles=[((255,214,188),ORANGE,"Shop"),((255,236,190),(240,170,30),"Food"),
               ((204,238,214),GREEN,"Ride"),((250,214,226),PINK,"Pay")]
        tw2=(pw-56-24)/2; th2=104
        for i,(bgc,fgc,lab) in enumerate(tiles):
            gx=px+28+(i%2)*(tw2+24); gy=py+184+(i//2)*(th2+20)
            s=0.6+0.4*spring(seg(local,0.15+i*0.13,0.6+i*0.13))
            cx,cy=gx+tw2/2,gy+th2/2; ww,hh=tw2*s,th2*s
            rr(d,[cx-ww/2,cy-hh/2,cx+ww/2,cy+hh/2],24,fill=bgc+(255,))
            if s>0.85:
                d.ellipse([gx+26,gy+24,gx+82,gy+80],fill=fgc+(255,))
                d.text((gx+100,gy+th2/2),lab,font=F(BOLD_F,40),fill=INK+(255,),anchor="lm")
        d.text((ox+36,oy+470),"App ready!",font=F(XB_F,56),fill=INK+(255,),anchor="lm")
        meta(d,ox,oy+470,w,idx,False)
        bw=330; pulse=1+0.03*(0.5+0.5*math.sin(local*3.6)) if local>0.8 else 1
        bx,by=ox+36,oy+h-92
        rr(d,[bx,by-(pulse-1)*40,bx+bw*pulse,by+72+(pulse-1)*40],34,fill=ORANGE+(255,))
        d.text((bx+bw*pulse/2-16,by+37),"Open App",font=F(XB_F,42),fill=WHITE+(255,),anchor="mm")
        ax=bx+bw*pulse-52
        d.line([ax-16,by+37,ax+16,by+37],fill=WHITE+(255,),width=7)
        d.line([ax+2,by+22,ax+18,by+37,ax+2,by+52],fill=WHITE+(255,),width=7,joint="curve")
    return layer(w,h,draw)

def phone_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h)
        cx,cy=ox+118,oy+h/2-14
        d.ellipse([cx-78,cy-78,cx+78,cy+78],fill=(255,232,214,255))
        rr(d,[cx-34,cy-58,cx+34,cy+58],14,outline=INK+(255,),width=8)
        d.line([cx-14,cy+42,cx+14,cy+42],fill=INK+(255,),width=7)
        s=spring(seg(local,0.35,0.85))
        if s>0.05:
            bx,by,br=cx+62,cy+58,40*s
            d.ellipse([bx-br,by-br,bx+br,by+br],fill=GREEN+(255,),outline=WHITE+(255,),width=5)
            d.line([bx-17*s,by+1,bx-5*s,by+14*s,bx+19*s,by-15*s],fill=WHITE+(255,),width=8,joint="curve")
        tx=ox+232
        d.text((tx,oy+78),"Technical knowledge",font=F(XB_F,50),fill=INK+(255,),anchor="lm")
        d.text((tx,oy+140),"avasaram ledhu.",font=F(XB_F,50),fill=ORANGE+(255,),anchor="lm")
        d.text((tx,oy+206),"Nee phone chaalu",font=F(MED_F,42),fill=GREY+(255,),anchor="lm")
        meta(d,ox,oy+h-34,w,idx,False)
    return layer(w,h,draw)

def price_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h,fill=INK)
        d.text((ox+44,oy+58),"K E V A L A M",font=F(XB_F,36),fill=ORANGE2+(255,),anchor="lm")
        rr(d,[ox+w-252,oy+28,ox+w-44,oy+88],30,fill=ORANGE+(255,))
        d.text((ox+w-148,oy+59),"ONLY",font=F(XB_F,36),fill=WHITE+(255,),anchor="mm")
        rf=F(RUPEE_F,150); nf=F(BLACK_F,168)
        d.text((ox+40,oy+196),"₹",font=rf,fill=ORANGE2+(255,),anchor="lm")
        d.text((ox+40+tw("₹",rf)+14,oy+196),"10",font=nf,fill=WHITE+(255,),anchor="lm")
        d.line([ox+44,oy+296,ox+w-44,oy+296],fill=(74,68,60,255),width=3)
        cnt=int(1000000*eo(seg(local,0.2,1.7)))
        d.text((ox+44,oy+362),inr(cnt),font=F(BLACK_F,84),fill=WHITE+(255,),anchor="lm")
        d.text((ox+44,oy+432),"free tokens",font=F(XB_F,44),fill=ORANGE2+(255,),anchor="lm")
        frac=eo(seg(local,0.2,1.7))
        bx,by,bw=ox+w-300,oy+404,256
        rr(d,[bx,by,bx+bw,by+22],11,fill=(74,68,60,255))
        if frac>0.02: rr(d,[bx,by,bx+max(22,bw*frac),by+22],11,fill=ORANGE+(255,))
    return layer(w,h,draw,shadow_a=130)

def final_layer(idx,m,w,h,t):
    ap=m[2]; local=t-ap
    def draw(d,img,ox,oy):
        card=grad(w,h,(255,138,61),(240,84,28))
        mask=Image.new("L",(w,h),0); ImageDraw.Draw(mask).rounded_rectangle([0,0,w-1,h-1],radius=42,fill=255)
        card.putalpha(mask); img.alpha_composite(card,(ox,oy)); d=ImageDraw.Draw(img)
        d.polygon([(ox+10,oy+h-34),(ox-14,oy+h-4),(ox+48,oy+h-4)],fill=(240,84,28,255))
        for i in range(26):                                   # confetti drift
            cx=ox+40+((i*173)%(w-80)); cy=oy+((i*97+int(local*46*(1+i%3)))%(h-40))+20
            col=[WHITE,YEL,(255,214,188)][i%3]
            d.ellipse([cx-7,cy-7,cx+7,cy+7],fill=col+(255,))
        d.text((ox+w/2,oy+128),"Julie ready!",font=F(BLACK_F,96),fill=WHITE+(255,),anchor="mm")
        d.text((ox+w/2,oy+218),"Ippude start cheyu",font=F(MED_F,46),fill=(255,236,220,255),anchor="mm")
        pulse=1+0.05*(0.5+0.5*math.sin(local*4.6))
        bw,bh=460*pulse,116*pulse; bx,by=ox+w/2-bw/2,oy+300-bh/2+58
        rr(d,[bx,by+14,bx+bw,by+bh+14],int(bh/2-1),fill=(214,72,20,255))
        rr(d,[bx,by,bx+bw,by+bh],int(bh/2-1),fill=WHITE+(255,))
        pcx=bx+86; pcy=by+bh/2
        d.polygon([(pcx-20,pcy-27),(pcx-20,pcy+27),(pcx+30,pcy)],fill=ORANGE+(255,))
        d.text((bx+bw/2+34,pcy+2),"Start",font=F(BLACK_F,58),fill=INK+(255,),anchor="mm")
        meta(d,ox,oy+h-36,w,idx,False)
    return layer(w,h,draw,shadow_a=120,r=42)

def jtext_layer(idx,m,w,h,t):
    if idx in _cache: return _cache[idx]
    def draw(d,img,ox,oy):
        card_base(d,img,ox,oy,w,h)
        f=F(MED_F,47)
        for i,s in enumerate(m[4]):
            d.text((ox+38,oy+34+i*60+24),s,font=f,fill=INK+(255,),anchor="lm")
        meta(d,ox,oy+h-34,w,idx,False)
    lay=layer(w,h,draw); _cache[idx]=lay; return lay

PAINTERS={"jtext":jtext_layer,"video1":video1_layer,"video2":video2_layer,"app":app_layer,
          "phone":phone_layer,"price":price_layer,"final":final_layer}

def typing_bubble(base,x,y,t,start):
    w,h=168,88
    lay=layer(w,h,lambda d,img,ox,oy:(card_base(d,img,ox,oy,w,h),None)[1],shadow_a=80)
    base.alpha_composite(lay,(int(x-PAD),int(y-PAD)))
    d=ImageDraw.Draw(base)
    for i in range(3):
        ph=math.sin((t-start)*7-i*1.05)
        cy=y+h/2-abs(ph)*16; r=15+3*ph
        cx=x+w/2+(i-1)*48
        d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=(176,164,146,255))

# ---------------- chrome: header + input ----------------
def header(img,t):
    d=ImageDraw.Draw(img)
    d.rectangle([0,0,W,198],fill=(255,252,246,255))
    d.line([0,198,W,198],fill=LGREY2+(255,),width=3)
    d.text((MARG,34),"9:45",font=F(BOLD_F,36),fill=INK+(255,),anchor="lm")
    for i in range(4):                                        # signal bars
        d.rounded_rectangle([W-238+i*22,44-(i+1)*7,W-224+i*22,44],radius=4,fill=INK+(255,))
    rr(d,[W-128,20,W-56,50],9,outline=INK+(255,),width=4)    # battery
    rr(d,[W-122,26,W-76,44],5,fill=GREEN+(255,))
    avatar(d,MARG+48,132,48)
    d.text((MARG+122,112),"Julie",font=F(XB_F,54),fill=INK+(255,),anchor="lm")
    pulse=0.75+0.25*math.sin(t*3.4)
    d.ellipse([MARG+124,146,MARG+146,168],fill=mix(GREEN,WHITE,1-pulse)+(255,))
    d.text((MARG+158,158),"online",font=F(MED_F,36),fill=GREEN+(255,),anchor="lm")
    for cx in (W-196,W-92):                                   # video / more icons
        d.ellipse([cx-38,94,cx+38,170],outline=LGREY2+(255,),width=3)
    d.rounded_rectangle([W-222,116,W-186,148],radius=9,outline=INK+(255,),width=6)
    d.polygon([(W-186,124),(W-164,112),(W-164,152),(W-186,140)],fill=INK+(255,))
    for i in range(3):
        d.ellipse([W-100,112+i*24,W-84,128+i*24],fill=INK+(255,))

USER_TEXT=[(m[2]," ".join(m[4])) for m in MSG if m[0]=="user"]
def input_bar(img,t):
    d=ImageDraw.Draw(img)
    d.rectangle([0,VIEW_BOT,W,H],fill=CREAM+(255,))
    cy=1666
    rr(d,[40,cy-44,892,cy+64],54,fill=(233,221,199,255))
    rr(d,[36,cy-54,888,cy+54],54,fill=WHITE+(255,),outline=LGREY2+(255,),width=3)
    d.ellipse([64,cy-30,124,cy+30],fill=(250,240,224,255))
    d.line([94,cy-16,94,cy+16],fill=GREY+(255,),width=7)
    d.line([78,cy,110,cy],fill=GREY+(255,),width=7)
    typed=""
    for (ap,txt) in USER_TEXT:
        if ap-0.78<=t<ap:
            n=int(len(txt)*clamp((t-(ap-0.78))/0.72)); typed=txt[:max(1,n)]
    if typed:
        d.text((152,cy+2),typed,font=F(MED_F,42),fill=INK+(255,),anchor="lm")
        if int(t*2.4)%2==0:
            cx=152+tw(typed,F(MED_F,42))+8
            d.line([cx,cy-26,cx,cy+26],fill=ORANGE+(255,),width=5)
    else:
        d.text((152,cy+2),"Message Julie...",font=F(MED_F,42),fill=(176,166,150,255),anchor="lm")
    scx=964; sp=1+0.06*math.sin(t*5) if typed else 1
    d.ellipse([scx-54*sp,cy-54*sp,scx+54*sp,cy+54*sp],fill=ORANGE+(255,))
    d.polygon([(scx-24,cy+22),(scx+30,cy-26),(scx+6,cy+26),(scx-2,cy+6)],fill=WHITE+(255,))

# ---------------- scene ----------------
def scene(t,beats,total):
    img=bg(); sc=scroll(t)
    for idx,(m,y,w,h) in enumerate(LAYOUT):
        kind,side,ap,ty,pay=m
        sy=y-sc
        if sy+h<180 or sy>VIEW_BOT+60: 
            pass
        if ty is not None and ty<=t<ap:
            if 150<sy<VIEW_BOT:
                d=ImageDraw.Draw(img); avatar(d,AV_X+32,sy+56,32)
                typing_bubble(img,J_X,sy,t,ty)
            continue
        if t<ap: continue
        if sy+h<170 or sy>VIEW_BOT+80: continue
        if kind=="date":
            paste_pop(img,date_layer(idx,m,w,h),(W-w)/2,sy,ap,t,"c"); continue
        if kind=="user":
            paste_pop(img,user_layer(idx,m,w,h),W-MARG-w,sy,ap,t,"br"); continue
        d=ImageDraw.Draw(img); avatar(d,AV_X+32,sy+h-32,32)
        settle={"video1":3.0,"video2":2.6,"app":1.6,"phone":1.0,"price":2.0}.get(kind)
        if settle and t-ap>settle:
            if idx not in _cache: _cache[idx]=PAINTERS[kind](idx,m,w,h,t)
            lay=_cache[idx]
        elif kind=="jtext":
            lay=PAINTERS[kind](idx,m,w,h,t)
        else:
            q=int(t*15)
            if _dyn.get(idx,(None,))[0]!=q:
                _dyn[idx]=(q,PAINTERS[kind](idx,m,w,h,q/15))
            lay=_dyn[idx][1]
        paste_pop(img,lay,J_X,sy,ap,t,"bl")
    input_bar(img,t)
    header(img,t)
    return img

if __name__=="__main__":
    cli(scene,"pres1-chat",261.6,caption_y=1790,dark_pill=True,accent=ORANGE)

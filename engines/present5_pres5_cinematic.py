#!/usr/bin/env python3
"""pres5 CINEMATIC PRODUCT FILM: dark hero phone, light sweep, callout lines."""
import math, random
from engines.present5_common import *
from PIL import Image, ImageDraw, ImageFilter

GOLD=(232,176,75); GOLD_D=(176,116,32); CREAM=(246,238,222); DIM=(196,186,166)
BG=make_bg((13,12,11),(4,4,6),glow=GOLD,glow_xy=(0.5,0.44),glow_a=20)
PW,PH=440,900; SW,SH=PW-36,PH-36
_rng=random.Random(11)
PARTS=[(_rng.uniform(60,1020),_rng.uniform(80,1620),_rng.uniform(1,3.2),
        _rng.uniform(6,20),_rng.uniform(0,6.28)) for _ in range(46)]

def _blur_ellipse(w,h,box,fill,blur):
    im=Image.new("RGBA",(w,h),(0,0,0,0)); ImageDraw.Draw(im).ellipse(box,fill=fill)
    return im.filter(ImageFilter.GaussianBlur(blur))
CONE=Image.new("RGBA",(W,H),(0,0,0,0))
ImageDraw.Draw(CONE).polygon([(W/2-90,0),(W/2+90,0),(W/2+430,1420),(W/2-430,1420)],
                             fill=(255,214,140,11))
CONE=CONE.filter(ImageFilter.GaussianBlur(60))
ELL=_blur_ellipse(760,170,[30,30,730,140],(0,0,0,190),34)
GLW=_blur_ellipse(640,120,[20,20,620,100],GOLD+(46,),30)
EGLOW=_blur_ellipse(900,520,[60,40,840,480],GOLD+(52,),70)

def rr2(d,box,r,**kw):
    w,h=box[2]-box[0],box[3]-box[1]
    if w<2 or h<2: return
    d.rounded_rectangle(box,radius=max(1,min(r,w/2-1,h/2-1)),**kw)

# ---------- phone screen contents (SW x SH) ----------
_GRAD={}
def grad_img(w,h,top,bottom):
    k=(w,h,top,bottom)
    if k not in _GRAD:
        col=Image.new("RGBA",(1,h))
        for y in range(h): col.putpixel((0,y),mix(top,bottom,y/max(1,h-1))+(255,))
        _GRAD[k]=col.resize((w,h))
    return _GRAD[k].copy()
def screen_base(top,bottom): return grad_img(SW,SH,top,bottom)

def status(d,dark=False):
    c=(30,28,24,255) if dark else (240,234,220,220)
    d.text((34,30),"9:41",font=F(BOLD_F,24),fill=c,anchor="lm")
    for i in range(4):
        d.rounded_rectangle([SW-96+i*13,38-(i*4),SW-88+i*13,42],radius=2,fill=c)
    rr2(d,[SW/2-52,16,SW/2+52,44],14,fill=(8,8,10,255))

def scr0(t,lt):  # idea typing -> video playing
    img=screen_base((34,28,20),(14,12,10)); d=ImageDraw.Draw(img); status(d)
    micro(img,SW/2,110,"JULIE",GOLD,tr=8,size=26)
    # chat bubble typing
    p=eo(seg(lt,0.1,0.7)); bw,bh=300,118
    bub=Image.new("RGBA",(bw,bh),(0,0,0,0)); bd=ImageDraw.Draw(bub)
    rr2(bd,[2,2,bw-2,bh-2],30,fill=CREAM+(255,))
    msg="Idea undha?"; n=int(len(msg)*clamp((lt-0.25)/0.75))
    bd.text((28,38),msg[:n]+("|" if lt<1.05 and int(t*2)%2==0 else ""),
            font=F(BOLD_F,34),fill=(24,22,18,255),anchor="lm")
    bd.text((28,82),"video kavali",font=F(SERIF_F,30),fill=(110,92,60,255),anchor="lm")
    paste_c(img,set_alpha(bub,p),SW/2+18,215+(1-p)*30)
    # video frame grows in
    vp=spring(seg(lt,0.75,1.45)); vw,vh=int(330*lerp(.7,1,vp)),int(470*lerp(.7,1,vp))
    if vp>0:
        fr=grad_img(vw,vh,(96,58,22),(28,20,34)); fd=ImageDraw.Draw(fr)
        fd.ellipse([vw*.30,vh*.10,vw*.70,vh*.38],fill=(246,205,120,235))
        fd.polygon([(0,vh*.58),(vw*.34,vh*.36),(vw*.62,vh*.58),(vw,vh*.42),(vw,vh*.72),(0,vh*.72)],fill=(26,20,30,255))
        fd.ellipse([vw*.40,vh*.40,vw*.60,vh*.54],fill=(12,10,12,150),outline=CREAM+(230,),width=3)
        fd.polygon([(vw*.47,vh*.44),(vw*.47,vh*.50),(vw*.55,vh*.47)],fill=CREAM+(255,))
        fd.text((vw/2,vh*.82),"VIDEO READY",font=F(XB_F,30),fill=CREAM+(255,),anchor="mm")
        prog=clamp((lt-0.9)/1.2)
        rr2(fd,[24,vh-34,vw-24,vh-24],5,fill=(255,255,255,70))
        if prog>0: rr2(fd,[24,vh-34,24+(vw-48)*prog,vh-24],5,fill=GOLD+(255,))
        mask=Image.new("L",(vw,vh),0); ImageDraw.Draw(mask).rounded_rectangle(
            [0,0,vw-1,vh-1],radius=28,fill=255); fr.putalpha(mask)
        paste_c(img,set_alpha(fr,clamp(vp*1.6)),SW/2,575)
    return img

def scr1(t,lt):  # edit timeline
    img=screen_base((22,20,26),(10,10,14)); d=ImageDraw.Draw(img); status(d)
    micro(img,SW/2,105,"EDITING",GOLD,tr=7,size=26)
    # preview
    p=eo(seg(lt,0.05,0.55)); pv=grad_img(330,380,(70,44,70),(24,26,48)); pd=ImageDraw.Draw(pv)
    pd.ellipse([105,45,225,165],fill=(246,205,120,235))
    pd.polygon([(0,270),(110,165),(210,270),(330,190),(330,380),(0,380)],fill=(20,18,34,255))
    pd.text((165,315),"hook first",font=F(SERIF_F,40),fill=CREAM+(255,),anchor="mm")
    m=Image.new("L",(330,380),0); ImageDraw.Draw(m).rounded_rectangle([0,0,329,379],radius=26,fill=255)
    pv.putalpha(m); paste_c(img,set_alpha(pv,p),SW/2,330)
    # timeline tracks
    cols=[GOLD,(120,180,255),(150,220,160)]; labels=["VIDEO","VOICE","MUSIC"]
    for r in range(3):
        y=585+r*82; d.text((38,y-24),labels[r],font=F(XB_F,20),fill=DIM+(255,),anchor="lm")
        x=38
        for k,wseg in enumerate([120,86,104]):
            q=eo(seg(lt,0.35+r*0.18+k*0.14,0.85+r*0.18+k*0.14))
            if q>0: rr2(d,[x,y,x+wseg*q,y+38],10,fill=cols[r]+(235,))
            x+=wseg+12
    # playhead sweeping
    px=38+330*clamp((lt-0.4)/1.7)
    d.line([(px,548),(px,830)],fill=CREAM+(255,),width=3)
    d.polygon([(px-9,540),(px+9,540),(px,556)],fill=CREAM+(255,))
    return img

def scr2(t,lt):  # app UI (cream pop)
    img=screen_base((248,243,232),(238,230,214)); d=ImageDraw.Draw(img); status(d,dark=True)
    d.text((38,105),"Mana Shop",font=F(BLACK_F,42),fill=(24,22,18,255),anchor="lm")
    d.text((38,150),"fresh • fast • home",font=F(SERIF_F,30),fill=(140,110,60,255),anchor="lm")
    rr2(d,[38,185,SW-38,238],26,fill=(255,255,255,255),outline=(225,214,192,255),width=2)
    d.text((62,212),"Search cheyu…",font=F(MED_F,27),fill=(150,140,120,255),anchor="lm")
    items=[("Tomato","₹40",(214,84,60)),("Milk","₹30",(120,160,220)),
           ("Rice","₹60",(232,176,75)),("Eggs","₹72",(150,200,140))]
    for i,(name,price,col) in enumerate(items):
        cx=38+ (i%2)*186; cy=262+(i//2)*236
        q=spring(seg(lt,0.2+i*0.16,0.75+i*0.16))
        if q<=0: continue
        card=Image.new("RGBA",(172,216),(0,0,0,0)); cd=ImageDraw.Draw(card)
        rr2(cd,[2,2,170,214],26,fill=(255,255,255,255))
        cd.ellipse([36,22,136,122],fill=col+(255,))
        cd.text((22,150),name,font=F(BOLD_F,30),fill=(24,22,18,255),anchor="lm")
        cd.text((22,188),price,font=F(RUPEE_F,28),fill=GOLD_D+(255,),anchor="lm")
        s=lerp(.8,1,q); card=card.resize((int(172*s),int(216*s)),Image.LANCZOS)
        img.alpha_composite(set_alpha(card,clamp(q*1.8)),
                            (int(cx+86-card.width/2),int(cy+108-card.height/2)))
    q=eo(seg(lt,0.6,1.0))
    if q>0:
        rr2(d,[38,SH-108,SW-38,SH-44],32,fill=(24,22,18,int(255*q)))
        d.text((SW/2,SH-76),"Order cheyu",font=F(BOLD_F,30),fill=CREAM+(int(255*q),),anchor="mm")
    return img

def scr3(t,lt):  # phone chaalu
    img=screen_base((26,24,20),(12,11,10)); d=ImageDraw.Draw(img); status(d)
    micro(img,SW/2,120,"JUST TAP",GOLD,tr=7,size=26)
    # big glowing tap button + ripple rings
    cx,cy=SW/2,400
    for k in range(3):
        ph=((t*0.55)+k/3)%1.0; r=90+ph*95
        d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=GOLD+(int(150*(1-ph)),),width=3)
    q=spring(seg(lt,0.15,0.8)); r=int(92*lerp(.7,1,q))
    d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=GOLD+(255,))
    # check
    cp=eo(seg(lt,0.55,1.05))
    if cp>0:
        pts=[(cx-42,cy+2),(cx-12,cy+34),(cx+46,cy-36)]
        seglen=[math.dist(pts[0],pts[1]),math.dist(pts[1],pts[2])]
        total=sum(seglen); dist=total*cp
        if dist<=seglen[0]:
            e=(lerp(pts[0][0],pts[1][0],dist/seglen[0]),lerp(pts[0][1],pts[1][1],dist/seglen[0]))
            d.line([pts[0],e],fill=(24,20,12,255),width=15)
        else:
            d.line([pts[0],pts[1]],fill=(24,20,12,255),width=15)
            f=(dist-seglen[0])/seglen[1]
            e=(lerp(pts[1][0],pts[2][0],f),lerp(pts[1][1],pts[2][1],f))
            d.line([pts[1],e],fill=(24,20,12,255),width=15)
    paste_reveal(img,text_layer("phone chaalu",SERIF_F,54,CREAM+(255,)),SW/2,620,seg(lt,0.5,1.1))
    paste_reveal(img,text_layer("technical avasaram ledhu",MED_F,27,DIM+(255,)),SW/2,690,seg(lt,0.8,1.4))
    q2=eo(seg(lt,1.1,1.6))
    if q2>0:
        rr2(d,[62,758,SW-62,818],30,outline=GOLD+(int(200*q2),),width=2)
        d.text((SW/2,789),"no laptop  •  no setup",font=F(BOLD_F,25),fill=CREAM+(int(255*q2),),anchor="mm")
    return img

def scr4(t,lt):  # price
    img=screen_base((38,28,14),(14,11,8)); d=ImageDraw.Draw(img); status(d)
    micro(img,SW/2,130,"KEVALAM",GOLD,tr=9,size=28)
    q=spring(seg(lt,0.15,0.95))
    lay=text_layer("₹10",RUPEE_F,150,CREAM+(255,))
    s=lerp(.72,1,q); lay=lay.resize((int(lay.width*s),int(lay.height*s)),Image.LANCZOS)
    paste_c(img,set_alpha(lay,clamp(q*1.8)),SW/2,330)
    d.line([(SW/2-70,470),(SW/2+70,470)],fill=GOLD+(255,),width=3)
    cnt=int(1000000*eo(seg(lt,0.7,2.1)))
    paste_c(img,text_layer(inr(cnt),BLACK_F,62,GOLD+(255,)),SW/2,565)
    paste_reveal(img,text_layer("free tokens",SERIF_F,52,CREAM+(255,)),SW/2,655,seg(lt,1.0,1.6))
    # token dots row lighting up
    for i in range(10):
        on=seg(lt,0.8+i*0.12,1.0+i*0.12); x=SW/2-135+i*30
        d.ellipse([x-8,748,x+8,764],fill=GOLD+(int(60+195*on),))
    q2=eo(seg(lt,1.5,2.0))
    if q2>0:
        rr2(d,[82,792,SW-82,848],28,fill=GOLD+(int(255*q2),))
        d.text((SW/2,821),"start cheyu",font=F(BOLD_F,27),fill=(26,20,10,int(255*q2)),anchor="mm")
    return img

def scr5(t,lt):  # ready (phone fading out anyway)
    img=screen_base((30,24,16),(12,10,8)); d=ImageDraw.Draw(img); status(d)
    paste_c(img,text_layer("JULIE",BLACK_F,74,CREAM+(255,),tr=4),SW/2,400)
    paste_c(img,text_layer("ready.",SERIF_F,64,GOLD+(255,)),SW/2,490)
    return img

SCREENS=[scr0,scr1,scr2,scr3,scr4,scr5]
CALLS=[  # side, y, title, font, subs
    ("R",600,"IDEA",BLACK_F,["cheppu,","video ready"]),
    ("L",700,"EDIT",BLACK_F,["Julie chesi","isthundhi"]),
    ("R",640,"APP",BLACK_F,["build kuda","chesthundhi"]),
    ("L",660,"PHONE",BLACK_F,["chaalu,","technical ledhu"]),
    ("R",620,"₹10",RUPEE_F,["10 lakh free","tokens"]),
]

def phone_layer(t,beat,lt,prev,plt):
    pad=70; img=Image.new("RGBA",(PW+pad*2,PH+pad*2),(0,0,0,0)); d=ImageDraw.Draw(img)
    # body
    rr2(d,[pad,pad,pad+PW,pad+PH],62,fill=(26,25,28,255))
    rr2(d,[pad,pad,pad+PW,pad+PH],62,outline=(90,84,72,255),width=2)
    # rim light: gold edge, side swings with orbit
    rim=0.5+0.5*math.sin(t*0.55)
    for i in range(5):
        a=int((30+120*rim)*(1-i/5))
        d.line([(pad+3+i,pad+90),(pad+3+i,pad+PH-90)],fill=GOLD+(a,),width=2)
        a2=int((30+120*(1-rim))*(1-i/5))
        d.line([(pad+PW-3-i,pad+90),(pad+PW-3-i,pad+PH-90)],fill=CREAM+(a2,),width=2)
    # side buttons
    rr2(d,[pad+PW,pad+210,pad+PW+5,pad+300],3,fill=(70,66,60,255))
    rr2(d,[pad-5,pad+180,pad,pad+250],3,fill=(70,66,60,255))
    # screen composite w/ crossfade+slide
    scr=Image.new("RGBA",(SW,SH),(0,0,0,255))
    tr=eo(seg(lt,0,0.42))
    if prev is not None and tr<1:
        scr.alpha_composite(SCREENS[prev](t,plt),(0,0))
        cur=set_alpha(SCREENS[beat](t,lt),tr)
        scr.alpha_composite(cur,(int((1-tr)*56),0))
    else:
        scr.alpha_composite(SCREENS[beat](t,lt),(0,0))
    # light sweep across glass
    sweep=((t%3.6)/3.6); sx=lerp(-260,SW+260,eio(sweep))
    band=Image.new("RGBA",(SW,SH),(0,0,0,0)); bd=ImageDraw.Draw(band)
    for i,w in enumerate([150,90,44]):
        bd.polygon([(sx-w,SH),(sx-w+SH*0.42,0),(sx+w+SH*0.42,0),(sx+w,SH)],
                   fill=(255,240,210,[26,34,44][i]))
    scr.alpha_composite(band.filter(ImageFilter.GaussianBlur(18)))
    mask=Image.new("L",(SW,SH),0); ImageDraw.Draw(mask).rounded_rectangle(
        [0,0,SW-1,SH-1],radius=46,fill=255)
    scr.putalpha(mask)
    img.alpha_composite(scr,(pad+18,pad+18))
    rr2(d,[pad+18,pad+18,pad+18+SW,pad+18+SH],46,outline=(255,255,255,36),width=2)
    return img

def callout(img,t,beat,beat_start,cx,cy,scale,alpha):
    if beat>=len(CALLS) or alpha<=0: return
    side,y,title,font,subs=CALLS[beat]
    lt=t-beat_start
    line_p=eo(seg(lt,0.18,0.55)); lab_p=eo(seg(lt,0.42,0.88))
    edge_x=cx+(PW/2*scale+6)*(1 if side=="R" else -1)
    lab_w=176; lab_x0=880 if side=="R" else 28
    lab_edge=lab_x0-14 if side=="R" else lab_x0+lab_w+14
    d=ImageDraw.Draw(img)
    if line_p>0:
        ex=lerp(edge_x,lab_edge,line_p)
        d.line([(edge_x,y),(ex,y)],fill=GOLD+(int(220*alpha),),width=2)
        # pulsing dot at phone edge
        pr=6+3*math.sin(t*4)
        d.ellipse([edge_x-pr,y-pr,edge_x+pr,y+pr],fill=GOLD+(int(255*alpha),))
        ring=((t*0.8)%1.0)*26
        d.ellipse([edge_x-ring,y-ring,edge_x+ring,y+ring],
                  outline=GOLD+(int(120*(1-ring/26)*alpha),),width=2)
    if lab_p<=0: return
    # label layer, masked reveal from line side
    lay=Image.new("RGBA",(lab_w,150),(0,0,0,0)); ld=ImageDraw.Draw(lay)
    size=fit_size(title,font,lab_w-6,52)
    if side=="R":
        ld.text((5,34),title,font=F(font,size),fill=CREAM+(255,),anchor="lm")
        for i,s in enumerate(subs):
            ld.text((7,84+i*38),s,font=F(SERIF_F,29),fill=DIM+(255,),anchor="lm")
    else:
        ld.text((lab_w-5,34),title,font=F(font,size),fill=CREAM+(255,),anchor="rm")
        for i,s in enumerate(subs):
            ld.text((lab_w-7,84+i*38),s,font=F(SERIF_F,29),fill=DIM+(255,),anchor="rm")
    vw=max(1,int(lab_w*lab_p))
    crop=lay.crop((0,0,vw,150)) if side=="R" else lay.crop((lab_w-vw,0,lab_w,150))
    px=lab_x0 if side=="R" else lab_x0+lab_w-vw
    img.alpha_composite(set_alpha(crop,alpha*lab_p),(int(px),int(y-52)))

def scene(t,beats,total):
    img=BG.copy(); d=ImageDraw.Draw(img)
    beat=beat_at(beats,t); bs=beats[beat]["start"]; lt=t-bs
    prev=beat-1 if beat>0 else None
    plt=t-beats[prev]["start"] if prev is not None else 0
    end_p=eo(seg(t,beats[5]["start"]+0.15,beats[5]["start"]+0.95))
    # spotlight cone + pulsing glow
    sway=int(math.sin(t*0.4)*36)
    img.alpha_composite(CONE,(sway,0))
    # particles / dust
    for (x,y,r,sp,ph) in PARTS:
        yy=(y-t*sp)%1560+60; xx=x+math.sin(t*0.5+ph)*16
        a=int(26+62*(0.5+0.5*math.sin(t*1.3+ph*3)))
        d.ellipse([xx-r,yy-r,xx+r,yy+r],fill=(255,226,170,a))
    # phone transform: push-in, orbit drift, tilt
    push=eio(clamp(t/10.4)); scale=lerp(1.20,1.34,push)
    intro=eo(seg(t,0.05,1.0)); scale*=lerp(0.86,1,intro)
    scale*=lerp(1,0.72,end_p)
    targets=[478,602,478,602,478,540]
    cx_t=targets[beat]
    if prev is not None:
        cx_t=lerp(targets[prev],cx_t,eio(seg(lt,0,0.75)))
    cx=cx_t+math.sin(t*0.45)*10; cy=812+math.sin(t*0.7)*9-70*end_p
    angle=2.6*math.sin(t*0.5)*(1-end_p)
    # floor shadow + glow ellipse
    img.alpha_composite(set_alpha(ELL,(1-end_p*0.7)*intro),
                        (int(cx-380),int(cy+PH*scale/2-46)))
    img.alpha_composite(set_alpha(GLW,1-end_p),
                        (int(cx-320),int(cy+PH*scale/2-30)))
    # phone + faint floor reflection
    ph=phone_layer(t,beat,lt,prev,plt)
    ph=ph.resize((int(ph.width*scale),int(ph.height*scale)),Image.LANCZOS)
    ph=ph.rotate(angle,expand=True,resample=Image.BICUBIC)
    ph=set_alpha(ph,intro*(1-end_p))
    if end_p<0.9:
        refl=ph.transpose(Image.FLIP_TOP_BOTTOM).resize(
            (ph.width,int(ph.height*0.30)),Image.BILINEAR).filter(ImageFilter.GaussianBlur(7))
        grad=Image.linear_gradient("L").resize((1,refl.height)).rotate(180)
        grad=grad.resize((refl.width,refl.height))
        ra=refl.getchannel("A").point(lambda v:int(v*0.20))
        from PIL import ImageChops
        refl.putalpha(ImageChops.multiply(ra,grad.point(lambda v:int(v*0.9))))
        img.alpha_composite(refl,(int(cx-refl.width/2),int(cy+PH*scale/2+18)))
    paste_c(img,ph,cx,cy)
    callout(img,t,beat,bs,cx,cy,scale,intro*(1-end_p))
    # ---- end wordmark ----
    if end_p>0:
        wp=eo(seg(t,beats[5]["start"]+0.55,beats[5]["start"]+1.35))
        img.alpha_composite(set_alpha(EGLOW,wp),(90,560))
        lay=text_layer("JULIE",BLACK_F,fit_size("JULIE",BLACK_F,950,300,tr_ratio=0.02),
                       CREAM+(255,),tr=5)
        s=lerp(0.9,1,wp); lay=lay.resize((int(lay.width*s),int(lay.height*s)),Image.LANCZOS)
        paste_c(img,set_alpha(lay,wp),W/2,745)
        paste_reveal(img,text_layer("ready.",SERIF_F,138,GOLD+(255,)),W/2,950,
                     seg(t,beats[5]["start"]+0.95,beats[5]["start"]+1.6))
        pp=spring(seg(t,beats[5]["start"]+1.25,beats[5]["start"]+1.85))
        if pp>0:
            pill=Image.new("RGBA",(620,96),(0,0,0,0)); pd=ImageDraw.Draw(pill)
            rr2(pd,[3,3,617,93],46,fill=CREAM+(255,))
            pd.text((310,50),"₹10  •  10 lakh free tokens",font=F(RUPEE_F,37),
                    fill=(26,22,16,255),anchor="mm")
            s2=lerp(.8,1,pp); pill=pill.resize((int(620*s2),int(96*s2)),Image.LANCZOS)
            paste_c(img,set_alpha(pill,clamp(pp*1.8)),W/2,1135)
            micro(img,W/2,1265,"IPPUDE START CHEYU",DIM,tr=9,size=30,
                  prog=seg(t,beats[5]["start"]+1.5,beats[5]["start"]+2.0))
    return img

if __name__=="__main__":
    cli(scene,"pres5-cinematic",196.0,caption_y=1760,dark_pill=False,accent=(176,116,32))

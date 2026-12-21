#!/usr/bin/env python3
"""Original motion-graphics renderer. Patterns inspired by public template
families (3D device launch / kinetic type+data / looping showcase);
all code, layout, text and assets are original. No site assets used."""
import math, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W,H,FPS=1080,1920,30
BLACK="/usr/share/fonts/truetype/noto/NotoSans-Black.ttf"
XB="/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf"
BOLD="/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
def F(p,s): return ImageFont.truetype(p,int(s))
def clamp(x,a=0,b=1): return max(a,min(b,x))
def seg(t,a,b): return clamp((t-a)/(b-a))
def eo(x): return 1-(1-x)**3
def eio(x): return x*x*(3-2*x)
def back(x):
    c=1.70158; return 1+(c+1)*(x-1)**3+c*(x-1)**2
def lerp(a,b,x): return a+(b-a)*x
def mix(c1,c2,x): return tuple(int(lerp(a,b,x)) for a,b in zip(c1,c2))

def gradient(top,bottom):
    y=np.linspace(0,1,H)[:,None,None]
    arr=(np.array(top)[None,None,:]*(1-y)+np.array(bottom)[None,None,:]*y)
    return Image.fromarray(np.repeat(arr,W,axis=1).astype(np.uint8)).convert("RGBA")

def orbs(img,t,cols,period=None):
    sw,sh=W//4,H//4
    ov=Image.new("RGBA",(sw,sh),(0,0,0,0)); d=ImageDraw.Draw(ov)
    ph=(2*math.pi*t/period) if period else t*0.35
    for i,c in enumerate(cols):
        x=sw*(0.2+0.6*((i*0.37+0.13)%1))+35*math.sin(ph+i*2.1)
        y=sh*(0.15+0.7*((i*0.29+0.1)%1))+40*math.cos(ph*0.9+i*1.7)
        r=75+20*i
        d.ellipse([x-r,y-r,x+r,y+r],fill=c+(70,))
    img.alpha_composite(ov.filter(ImageFilter.GaussianBlur(30)).resize((W,H),Image.BILINEAR))

_VIG=None
def grain_vig(img):
    global _VIG
    if _VIG is None:
        v=Image.new("L",(W//4,H//4),0); d=ImageDraw.Draw(v)
        d.ellipse([-W*0.35/4,-H*0.25/4,W*1.35/4,H*1.25/4],fill=255)
        v=v.filter(ImageFilter.GaussianBlur(45)).resize((W,H),Image.BILINEAR)
        _VIG=Image.eval(v,lambda p:120-p*120//255)
    img.paste(Image.new("RGBA",(W,H),(0,0,0,120)),(0,0),_VIG)

def txt(d,xy,s,font,fill,anchor="mm",spacing=6):
    d.multiline_text(xy,s,font=font,fill=fill,anchor=anchor,align="center",spacing=spacing)

def glass(base,box,r=36,alpha=42,outline=(255,255,255,110)):
    x0,y0,x1,y1=[int(v) for v in box]
    ov=Image.new("RGBA",(max(1,x1-x0),max(1,y1-y0)),(0,0,0,0)); d=ImageDraw.Draw(ov)
    d.rounded_rectangle([0,0,x1-x0-1,y1-y0-1],radius=r,fill=(22,24,64,alpha),outline=outline,width=2)
    base.alpha_composite(ov,(x0,y0))

def pill(d,cx,cy,s,font,bg,fg=(255,255,255,255)):
    tw=d.textlength(s,font=font); pad=34
    d.rounded_rectangle([cx-tw/2-pad,cy-42,cx+tw/2+pad,cy+42],radius=42,fill=bg)
    txt(d,(cx,cy-2),s,font,fg)

# ---------- phone layer (original UI) ----------
def phone_layer():
    pw,ph=560,1140
    img=Image.new("RGBA",(pw+60,ph+60),(0,0,0,0)); d=ImageDraw.Draw(img)
    d.rounded_rectangle([30,30,30+pw,30+ph],radius=64,fill=(16,18,32,255),outline=(255,255,255,160),width=3)
    d.rounded_rectangle([48,48,48+pw-36,48+ph-36],radius=50,fill=(245,247,255,255))
    d.rounded_rectangle([pw/2-60,66,pw/2+60,92],radius=13,fill=(16,18,32,255))
    # header
    d.ellipse([86,130,166,210],fill=(99,102,241,255))
    txt(d,(126,168),"J",F(BLACK,44),(255,255,255,255))
    d.text((186,138),"Julie",font=F(XB,40),fill=(20,22,40,255))
    d.text((186,186),"online • ready",font=F(BOLD,26),fill=(90,200,140,255))
    # chat bubbles
    bubbles=[("Naaku oka video\ncheyyi Julie",True),("Sare ajju!\nEdit chesthunna…",False),
             ("Music + captions\nkuda add cheyyi",True),("Done! Ready!",False)]
    y=260
    for s,me in bubbles:
        lines=s.split("\n"); bh=44*len(lines)+36
        if me:
            d.rounded_rectangle([pw-330,y,pw-30,y+bh],radius=30,fill=(99,102,241,255))
            d.multiline_text((pw-300,y+18),s,font=F(BOLD,32),fill=(255,255,255,255),spacing=8)
        else:
            d.rounded_rectangle([80,y,410,y+bh],radius=30,fill=(226,230,248,255))
            d.multiline_text((110,y+18),s,font=F(BOLD,32),fill=(25,28,50,255),spacing=8)
        y+=bh+34
    # progress
    d.rounded_rectangle([80,y+10,pw-30,y+34],radius=12,fill=(220,224,240,255))
    d.rounded_rectangle([80,y+10,80+(pw-110)*0.82,y+34],radius=12,fill=(34,197,140,255))
    d.text((80,y+52),"Rendering… 82%",font=F(BOLD,28),fill=(90,95,120,255))
    # input
    d.rounded_rectangle([80,ph-120,pw-140,ph-40],radius=40,fill=(255,255,255,255),outline=(210,215,235,255),width=2)
    d.text((116,ph-98),"Type cheyyi…",font=F(BOLD,30),fill=(150,155,175,255))
    d.ellipse([pw-120,ph-120,pw-40,ph-40],fill=(99,102,241,255))
    txt(d,(pw-80,ph-82),"▲",F("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",36),(255,255,255,255))
    return img

PHONE=phone_layer()
CARDS_A=[("▶","Video Edit",(236,72,153)),("♪","Music",(34,197,140)),
         ("✎","Captions",(245,158,11)),("★","Post Ready",(56,189,248))]

def scene_a(t):
    img=gradient((10,10,38),(38,16,84)); orbs(img,t,[(99,102,241),(236,72,153),(56,189,248)])
    d=ImageDraw.Draw(img)
    # headline
    p=eo(seg(t,0.2,1.0))
    txt(d,(W/2,190-40*(1-p)),"MEET JULIE",F(BLACK,96),(255,255,255,int(255*p)))
    txt(d,(W/2,282),"nee AI video editor",F(BOLD,44),(190,195,255,int(255*p)))
    # phone: rise + tilt + camera push
    rise=eo(seg(t,0.5,1.8)); push=1+0.10*eio(seg(t,2,9))
    scale=(0.72+0.28*rise)*push
    pw,ph=int(PHONE.width*scale),int(PHONE.height*scale)
    ph_img=PHONE.resize((pw,ph),Image.LANCZOS)
    tilt=math.sin(min(t,9)*0.55)*4.5*(1-seg(t,9,10.5))
    ph_img=ph_img.rotate(tilt,expand=True,resample=Image.BICUBIC)
    cx,cy=W/2,1080-260*(1-rise)+30*math.sin(t*1.4)
    # shadow
    sh=Image.new("RGBA",(W//2,H//4),(0,0,0,0)); sd=ImageDraw.Draw(sh)
    sd.ellipse([cx/2-pw*0.21,60,cx/2+pw*0.21,105],fill=(0,0,0,150))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(20)).resize((W,H//2),Image.BILINEAR),(0,int(cy+ph*0.44)-120))
    img.alpha_composite(ph_img,(int(cx-ph_img.width/2),int(cy-ph_img.height/2)))
    d=ImageDraw.Draw(img)
    # floating glass cards
    pos=[(205,600),(875,680),(195,1360),(885,1450)]
    for i,(ic,label,col) in enumerate(CARDS_A):
        q=back(seg(t,1.6+i*0.55,2.4+i*0.55))
        if q<0.05: continue
        x,y=pos[i]; y+=26*math.sin(t*1.8+i*1.6)
        x=lerp(W/2,x,clamp(q)); y=lerp(1080,y,clamp(q))
        cw,chh=330*q,150*q
        glass(img,[x-cw/2,y-chh/2,x+cw/2,y+chh/2],r=int(34*q),alpha=185)
        d=ImageDraw.Draw(img)
        if q>0.6:
            d.ellipse([x-118,y-38,x-42,y+38],fill=col+(255,))
            txt(d,(x-80,y-2),ic,F("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",40),(255,255,255,255))
            d.text((x-24,y-24),label,font=F(XB,33),fill=(255,255,255,255))
    # end card
    e=eo(seg(t,9.6,10.6))
    if e>0:
        ov=Image.new("RGBA",(W,H),(8,8,30,int(215*e))); img.alpha_composite(ov)
        d=ImageDraw.Draw(img); s=0.8+0.2*back(seg(t,9.6,10.8))
        txt(d,(W/2,860),"JULIE",F(BLACK,int(190*s)),(255,255,255,int(255*e)))
        txt(d,(W/2,1010),"idea cheppu. video ready.",F(BOLD,50),(190,195,255,int(255*e)))
        if t>10.8: pill(d,W/2,1160,"₹10  •  andariki",F(XB,44),(99,102,241,255))
    grain_vig(img); return img

# ---------- scene B kinetic + data ----------
WORDS=[("IDEA", (255,255,255)),("CHETHA?",(245,158,11)),("JULIE",(99,140,255)),
       ("CHESTUNDI!",(34,220,150)),("VIDEO",(236,72,153)),("READY!",(255,255,255))]
def scene_b(t):
    img=gradient((14,14,20),(24,20,48)); orbs(img,t,[(99,102,241),(245,158,11)])
    d=ImageDraw.Draw(img)
    if t<4.8:  # kinetic words, beat cuts
        idx=min(int(t/0.8),5); lt=t-idx*0.8
        word,col=WORDS[idx]
        s=0.6+0.4*back(seg(lt,0,0.32)); slide=(1-eo(seg(lt,0,0.3)))*((1 if idx%2 else -1)*260)
        # accent bars
        for i in range(5):
            yy=520+i*190; off=((t*700+i*240)%(W+500))-250
            d.rounded_rectangle([off-160,yy,off+160,yy+16],radius=8,fill=col+(70,))
        size=int(150*s) if len(word)<=6 else int(118*s)
        txt(d,(W/2+slide,H/2-40),word,F(BLACK,size),col+(255,))
        txt(d,(W/2,H/2+150),"• • •",F(BLACK,60),(255,255,255,160))
    elif t<8.6:  # counter + bars
        lt=t-4.8
        txt(d,(W/2,330),"FREE TOKENS",F(XB,54),(190,195,255,255))
        n=int(1000000*eo(seg(lt,0.2,2.2)))
        txt(d,(W/2,560),f"{n:,}",F(BLACK,150),(255,255,255,255))
        txt(d,(W/2,690),"10 lakh tokens • free tier",F(BOLD,44),(34,220,150,255))
        vals=[0.35,0.55,0.45,0.75,1.0]; cols=[(99,102,241),(56,189,248),(236,72,153),(245,158,11),(34,197,140)]
        labels=["Edit","Music","Voice","Post","Grow"]
        for i,(v,c,lab) in enumerate(zip(vals,cols,labels)):
            g=eo(seg(lt,0.6+i*0.28,1.8+i*0.28)); bh=560*v*g
            x=150+i*165
            d.rounded_rectangle([x,1500-bh,x+105,1500],radius=20,fill=c+(255,))
            txt(d,(x+52,1565),lab,F(BOLD,34),(220,225,255,255))
        d.line([110,1500,970,1500],fill=(255,255,255,120),width=3)
    else:  # line chart + stack
        lt=t-8.6
        txt(d,(W/2,360),"ROJU ROJU",F(BLACK,104),(255,255,255,255))
        txt(d,(W/2,475),"growth up!",F(XB,56),(34,220,150,255))
        pts=[(140,1280),(330,1180),(500,1210),(680,980),(850,760),(960,620)]
        prog=eo(seg(lt,0.2,1.8)); total=sum(math.dist(pts[i],pts[i+1]) for i in range(len(pts)-1))
        drawn=prog*total; acc=0
        for i in range(len(pts)-1):
            seglen=math.dist(pts[i],pts[i+1])
            if drawn<=acc: break
            f=clamp((drawn-acc)/seglen)
            end=(lerp(pts[i][0],pts[i+1][0],f),lerp(pts[i][1],pts[i+1][1],f))
            d.line([pts[i],end],fill=(34,220,150,255),width=14,joint="curve")
            acc+=seglen
        for (x,y) in pts[:max(1,int(prog*len(pts)))]:
            d.ellipse([x-16,y-16,x+16,y+16],fill=(255,255,255,255))
        e=back(seg(lt,2.0,2.7))
        if e>0.15: pill(d,W/2,1560,"JULIE tho start cheyyi →",F(XB,int(46*clamp(e))),(99,102,241,255))
    grain_vig(img); return img

# ---------- scene C seamless loop ----------
LOOP_CARDS=[("▶","Edit",(99,102,241)),("♪","Music",(236,72,153)),("◎","Voice",(56,189,248)),
            ("✎","Captions",(245,158,11)),("▣","Post",(34,197,140)),("☰","Chat",(168,85,247)),
            ("◧","Design",(244,114,182)),("★","Launch",(251,146,60))]
def scene_c(t,dur=12.0):
    ph=2*math.pi*t/dur
    top=mix((12,10,44),(30,10,54),0.5+0.5*math.sin(ph))
    img=gradient(top,(10,26,54)); orbs(img,t,[(99,102,241),(236,72,153),(56,189,248)],period=dur)
    # grid dots drifting (periodic)
    d=ImageDraw.Draw(img)
    off=(t/dur*120)%120
    for gx in range(-1,11):
        for gy in range(17):
            x=gx*120+off; y=gy*120+60
            d.ellipse([x-4,y-4,x+4,y+4],fill=(255,255,255,36))
    # orbit cards sorted by depth
    items=[]
    for i,(ic,label,col) in enumerate(LOOP_CARDS):
        a=ph+i*2*math.pi/len(LOOP_CARDS)
        x=W/2+360*math.cos(a); y=1020+430*math.sin(a)
        depth=0.5+0.5*math.sin(a)  # front when sin>0
        items.append((depth,x,y,ic,label,col))
    # center title behind front cards
    txt(d,(W/2,930),"JULIE",F(BLACK,150),(255,255,255,255))
    txt(d,(W/2,1055),"anni okka app lo",F(BOLD,48),(190,195,255,255))
    for depth,x,y,ic,label,col in sorted(items,key=lambda z:z[0]):
        s=0.62+0.55*depth; cw,chh=300*s,190*s
        alpha=int(120+135*depth)
        ov=Image.new("RGBA",(int(cw),int(chh)),(0,0,0,0)); od=ImageDraw.Draw(ov)
        od.rounded_rectangle([0,0,int(cw)-1,int(chh)-1],radius=int(36*s),
                             fill=col+(alpha,),outline=(255,255,255,alpha),width=2)
        img.alpha_composite(ov,(int(x-cw/2),int(y-chh/2))); d=ImageDraw.Draw(img)
        txt(d,(x,y-34*s),ic,F("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",int(64*s)),(255,255,255,alpha))
        txt(d,(x,y+48*s),label,F(XB,int(42*s)),(255,255,255,alpha))
    pill(d,W/2,1700,"loop • showcase • ready",F(BOLD,40),(30,32,72,255),(230,235,255,255))
    grain_vig(img); return img

SCENES={"a":(scene_a,12.0),"b":(scene_b,12.0),"c":(lambda t:scene_c(t,12.0),12.0)}

def music(path,dur,root=220.0):
    sr=44100; n=int(sr*dur); x=np.zeros(n)
    bpm=120; beat=60/bpm
    chords=[[1,1.25,1.5],[0.89,1.125,1.335],[1.125,1.41,1.687],[0.75,0.94,1.125]]
    tt=np.arange(n)/sr
    for bar in range(int(dur/(beat*4))+1):
        ch=chords[bar%4]; start=bar*beat*4
        for f in ch:  # pad
            segm=(tt>=start)&(tt<start+beat*4)
            env=np.minimum(1,(tt[segm]-start)*4)*np.minimum(1,(start+beat*4-tt[segm])*2)
            x[segm]+=0.05*np.sin(2*np.pi*root*f*(tt[segm]-start))*env
        for b in range(4):
            s0=start+b*beat; i0=int(s0*sr)
            if i0>=n: break
            L=min(int(0.22*sr),n-i0); lt=np.arange(L)/sr
            x[i0:i0+L]+=0.5*np.sin(2*np.pi*(110-60*lt)*lt)*np.exp(-lt*14)  # kick
            x[i0:i0+L]+=0.16*np.sin(2*np.pi*root/2*ch[0]*lt)*np.exp(-lt*6)  # bass
            j=i0+int(beat/2*sr)
            if j<n:
                L2=min(int(0.05*sr),n-j); rng=np.random.default_rng(bar*8+b)
                x[j:j+L2]+=0.07*rng.standard_normal(L2)*np.exp(-np.arange(L2)/sr*90)  # hat
            f=ch[b%3]*2
            x[i0:i0+L]+=0.09*np.sin(2*np.pi*root*f*lt)*np.exp(-lt*9)  # pluck
    x=np.clip(x,-0.92,0.92)
    fade=int(0.4*sr); x[:fade]*=np.linspace(0,1,fade); x[-fade:]*=np.linspace(1,0,fade)
    with wave.open(path,"wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((x*32767).astype(np.int16).tobytes())

def render(key,out):
    fn,dur=SCENES[key]; wav=out+".wav"
    music(wav,dur,root={"a":220.0,"b":196.0,"c":246.9}[key])
    cmd=["ffmpeg","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),
         "-i","-","-i",wav,"-c:v","libx264","-pix_fmt","yuv420p","-crf","17","-preset","medium",
         "-c:a","aac","-b:a","192k","-shortest",out]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE,stderr=subprocess.DEVNULL)
    for i in range(int(dur*FPS)):
        p.stdin.write(fn(i/FPS).convert("RGB").tobytes())
    p.stdin.close(); p.wait()
    subprocess.run(["rm","-f",wav])
    print(out,"rc",p.returncode)

if __name__=="__main__":
    render(sys.argv[1],sys.argv[2])

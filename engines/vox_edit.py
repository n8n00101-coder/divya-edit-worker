#!/usr/bin/env python3
"""vox_edit.py — free Vox-style paper-collage reel renderer.

Reverse-engineered from the public technique shown in a Vox-animation reel.
DEFAULT output is the main edit itself, full-screen edge-to-edge: collage
scenes fill the whole 1080x1920 frame, hook line over the first scene,
spring-in big words, fir-tree lens-pass transitions, voice-synced.
No editing dashboard (comment/chat cards, checklist, BEFORE/AFTER cards,
timeline, dark stage) unless config explicitly sets "dashboard": true —
that framing is an optional showcase mode, never the delivered default.
All code/content original.

Usage:
    python3 scripts/vox_edit.py <config.json> <output.mp4> [--no-voice]
    python3 scripts/vox_edit.py <config.json> <output.mp4> --stills <dir>

Requirements: python3, Pillow, ffmpeg/ffprobe. No paid APIs or keys.
Voice (optional) uses the free Google Translate TTS endpoint; if it fails,
the render continues with music+SFX only and says so.
Output: 1080x1920, 30 fps, H.264 + AAC.
"""
import json, math, os, random, subprocess, sys, tempfile, urllib.parse, urllib.request, wave
from array import array
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

W, H, FPS = 1080, 1920, 30
random.seed(7)

# ---------------------------------------------------------------- fonts
FONT_DIRS = ["/usr/share/fonts/truetype/noto/", "/usr/share/fonts/truetype/dejavu/",
             "/usr/share/fonts/", os.path.expanduser("~/.fonts/")]
def find_font(names):
    for n in names:  # name priority first (DejaVu must win for check/heart glyphs)
        for d in FONT_DIRS:
            p = os.path.join(d, n)
            if os.path.exists(p):
                return p
    for d in FONT_DIRS:  # last resort: any ttf under dir
        if os.path.isdir(d):
            for root, _, files in os.walk(d):
                for f in files:
                    if f.lower().endswith(".ttf"):
                        return os.path.join(root, f)
    raise SystemExit("No TTF font found. Install fonts-noto / fonts-dejavu.")

F_BOLD = find_font(["NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf"])
F_REG = find_font(["NotoSans-Regular.ttf", "DejaVuSans.ttf"])
F_COND = find_font(["NotoSansDisplay-ExtraCondensedBlack.ttf",
                    "NotoSans-ExtraCondensedBlack.ttf", "DejaVuSans-Bold.ttf"])
F_SCRIPT = find_font(["NotoSerif-BoldItalic.ttf", "DejaVuSerif-BoldItalic.ttf", "DejaVuSans-Bold.ttf"])
F_DV = find_font(["DejaVuSans-Bold.ttf", "NotoSans-Bold.ttf"])  # check/heart glyphs

def f_bold(s): return ImageFont.truetype(F_BOLD, s)
def f_reg(s): return ImageFont.truetype(F_REG, s)
def f_cond(s): return ImageFont.truetype(F_COND, s)
def f_script(s): return ImageFont.truetype(F_SCRIPT, s)
def f_dv(s): return ImageFont.truetype(F_DV, s)

def clamp01(x): return max(0.0, min(1.0, x))
def ease_out_back(x):
    x = clamp01(x); c = 1.9
    return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2

def ffprobe_dur(path):
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
        "format=duration", "-of", "csv=p=0", str(path)])
    return float(out)

# ---------------------------------------------------------------- voice
def make_voice(lines, lang, workdir):
    """lines: list of text (intro + scenes). Returns list of (wav_path, dur) or None."""
    segs = []
    for i, text in enumerate(lines):
        if not text:
            segs.append((None, 0.0)); continue
        raw = workdir / f"vo{i}_raw.mp3"; tight = workdir / f"vo{i}.wav"
        try:
            url = ("https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob"
                   f"&tl={lang}&q=" + urllib.parse.quote(text))
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            raw.write_bytes(urllib.request.urlopen(req, timeout=30).read())
        except Exception as e:
            print(f"voice: TTS failed ({e}); continuing without voice", flush=True)
            return None
        # pause-tighten + slight speed + constant loud level
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af",
            "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,"
            "areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08,areverse,"
            "silenceremove=stop_periods=-1:stop_threshold=-42dB:stop_silence=0.10,"
            "atempo=1.07,loudnorm=I=-16:TP=-1.5:LRA=7,aresample=44100", str(tight)], check=True)
        segs.append((tight, ffprobe_dur(tight)))
    return segs

# ---------------------------------------------------------------- music/SFX (synthesized, stdlib only)
def make_music_sfx(total, scene_starts, workdir, whoosh_starts=None):
    SR = 44100; n = int(SR * total)
    music = array("f", bytes(4 * n)); sfx = array("f", bytes(4 * n))
    chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6],
              [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]]
    step = 0.42
    for i in range(int(total / step)):  # soft pluck arpeggio
        f = chords[(i // 4) % 4][i % 3] * (2 if i % 8 >= 4 else 1)
        s = int(i * step * SR); L = int(0.5 * SR)
        for j in range(min(L, n - s)):
            tt = j / SR
            music[s + j] += (0.055 * math.sin(2 * math.pi * f * tt)
                             + 0.02 * math.sin(2 * math.pi * f * 2 * tt)) * math.exp(-tt * 7)
    for i in range(int(total / 0.84)):  # bass pulse
        f = chords[i % 4][0] / 2; s = int(i * 0.84 * SR); L = int(0.7 * SR)
        for j in range(min(L, n - s)):
            tt = j / SR
            music[s + j] += 0.05 * math.sin(2 * math.pi * f * tt) * math.exp(-tt * 4)
    for j in range(n):  # fade in/out
        music[j] *= min(1.0, (j / SR) / 0.3) * min(1.0, (total - j / SR) / 0.6)
    rng = random.Random(3)
    for st in (scene_starts if whoosh_starts is None else whoosh_starts):  # whoosh on fir sweep
        s = max(0, int((st - 0.05) * SR)); L = int(0.55 * SR)
        acc = 0.0
        for j in range(min(L, n - s)):
            acc += (rng.uniform(-1, 1) - acc) / 22.0  # crude lowpass
            sfx[s + j] += 1.6 * acc * (math.sin(math.pi * j / L) ** 1.5)
    for st in scene_starts:  # pop on word spring
        s2 = int((st + 0.5) * SR); L2 = int(0.16 * SR)
        for j in range(min(L2, n - s2)):
            tt = j / SR
            sfx[s2 + j] += 0.16 * math.sin(2 * math.pi * (520 - 900 * tt) * tt) * math.exp(-tt * 22)
    paths = []
    for name, sig in [("music.wav", music), ("sfx.wav", sfx)]:
        p = workdir / name
        frames = array("h", (int(max(-0.95, min(0.95, v)) * 32767) for v in sig))
        with wave.open(str(p), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes(frames.tobytes())
        paths.append(p)
    return paths

# ---------------------------------------------------------------- renderer
class VoxEdit:
    CARD = (412, 470, 1042, 1400)
    CW, CH = CARD[2] - CARD[0], CARD[3] - CARD[1]  # 630x930

    def __init__(self, cfg, cfg_dir, starts, total):
        self.cfg = cfg; self.starts = starts; self.total = total
        self.scenes = cfg["scenes"]
        self.dashboard = bool(cfg.get("dashboard", False))  # full-screen main edit is default
        self.plates = []; self.plate_src = []
        for sc in self.scenes:
            p = Path(sc["image"])
            if not p.is_absolute():
                p = cfg_dir / p
            src = Image.open(p).convert("RGB")
            self.plate_src.append(src)
            self.plates.append(src.resize((780, 1140), Image.LANCZOS))
        g = ImageOps.grayscale(self.plates[0])
        edges = g.filter(ImageFilter.FIND_EDGES)
        sk = ImageOps.invert(edges).point(lambda v: 235 if v > 200 else int(v * 0.75))
        self.sketch = Image.merge("RGB", (sk, sk, sk))
        self.mask = Image.new("L", (self.CW, self.CH), 0)
        ImageDraw.Draw(self.mask).rounded_rectangle([0, 0, self.CW, self.CH], 28, fill=255)
        self.bg = self._stage()
        self.fir = self._fir_strip(self.CH + 80)
        self.fir_full = self._fir_strip(H + 80)
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle(
            [self.CARD[0] + 6, self.CARD[1] + 12, self.CARD[2] + 6, self.CARD[3] + 12],
            28, fill=(0, 0, 0, 130))
        self.shadow = sh.filter(ImageFilter.GaussianBlur(10))
        self._plate_cache = {}; self._word_cache = {}

    def _stage(self):
        bg = Image.new("RGB", (W, H), (10, 14, 22)); d = ImageDraw.Draw(bg, "RGBA")
        for x in range(0, W, 54):
            shade = 18 + int(14 * abs(math.sin(x / 140)))
            d.rectangle([x, 0, x + 26, H], fill=(shade, shade + 6, shade + 16, 255))
        for _ in range(60):
            x = random.randint(-200, W); y = random.randint(0, H); l = random.randint(120, 420)
            d.line([x, y, x - l * 0.35, y + l],
                   fill=(90, 140, 200, random.randint(10, 34)), width=random.randint(2, 7))
        return bg.filter(ImageFilter.GaussianBlur(1.2))

    def _fir_strip(self, height):
        fir = Image.new("RGBA", (980, height), (0, 0, 0, 0)); fd = ImageDraw.Draw(fir)
        hs = height / (self.CH + 80)  # scale tree heights to strip height
        def tree(cx, base, h, w, col):
            for i in range(6):
                yy = base - h * i / 6; ww = w * (1 - i * 0.13); hh = h / 3.4
                fd.polygon([(cx - ww / 2, yy), (cx + ww / 2, yy), (cx, yy - hh)], fill=col)
            fd.rectangle([cx - 9, base - 14, cx + 9, base + 30], fill=(30, 22, 18, 255))
            for _ in range(46):  # snow specks
                px = cx + random.uniform(-w / 2, w / 2) * (1 - abs(random.uniform(0, 1)) * 0.5)
                py = base - random.uniform(0, h * 0.92)
                fd.ellipse([px, py, px + random.randint(4, 11), py + 3], fill=(235, 244, 255, 215))
        for cx, h, w in [(90, 760, 300), (250, 980, 380), (430, 700, 280),
                         (590, 1020, 400), (770, 780, 320), (920, 940, 360)]:
            tree(cx, height - 10, h * hs, w, (16, 38, 40, 255))
        return fir.filter(ImageFilter.GaussianBlur(2.5))

    @staticmethod
    def card(base, box, r=26, fill=(22, 27, 38, 242), outline=(90, 105, 135, 160)):
        x0, y0, x1, y1 = box
        ov = Image.new("RGBA", (x1 - x0 + 16, y1 - y0 + 24), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        od.rounded_rectangle([12, 16, x1 - x0 + 12, y1 - y0 + 16], r, fill=(0, 0, 0, 110))
        od.rounded_rectangle([8, 8, x1 - x0 + 8, y1 - y0 + 8], r, fill=fill, outline=outline, width=2)
        base.alpha_composite(ov, (x0 - 8, y0 - 8))
        return ImageDraw.Draw(base, "RGBA")

    def plate_crop(self, idx, prog):
        k = (idx, int(prog * 14))
        if k not in self._plate_cache:
            p = self.plates[idx]; pr = k[1] / 14
            scale = 1.0 - 0.10 * pr  # slow push-in
            cw, ch = int(700 * scale), int(1035 * scale)
            x = int((p.width - cw) / 2 + 18 * math.sin(pr * 2.2))
            y = int((p.height - ch) * 0.42 - 26 * pr)
            self._plate_cache[k] = p.crop((x, y, x + cw, y + ch)).resize((self.CW, self.CH), Image.LANCZOS)
        return self._plate_cache[k]

    def draw_word(self, img, idx, t_local, CW=None, CH=None):
        CW = CW or self.CW; CH = CH or self.CH
        k = CW / self.CW  # scale type/positions to target width
        ov = Image.new("RGBA", (CW, CH), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
        sc = self.scenes[idx]
        a = clamp01((t_local - 0.25) / 0.4)
        if a > 0 and sc.get("script_line"):
            f = f_script(int(44 * k)); txt = sc["script_line"]
            while od.textlength(txt, font=f) > CW - 60 * k and f.size > 26:  # never clip
                f = f_script(f.size - 2)
            tw = od.textlength(txt, font=f)
            sy = int(150 * CH / self.CH)
            od.text(((CW - tw) / 2 + 2, sy + 2), txt, font=f, fill=(255, 255, 255, int(200 * a)))
            od.text(((CW - tw) / 2, sy), txt, font=f, fill=(196, 30, 52, int(255 * a)))
        word = sc["word"].upper(); f = f_cond(int(196 * k))
        widths = [od.textlength(ch, font=f) for ch in word]
        total = sum(widths) + 6 * k * (len(word) - 1)
        if total > CW - 50 * k:  # shrink long words to fit
            f = f_cond(int(f.size * (CW - 50 * k) / total))
            widths = [od.textlength(ch, font=f) for ch in word]
            total = sum(widths) + 6 * k * (len(word) - 1)
        x = (CW - total) / 2
        for i, ch in enumerate(word):
            lt = (t_local - 0.45 - i * 0.07) / 0.55  # spring in, letter by letter
            if lt <= 0:
                x += widths[i] + 6 * k; continue
            s = ease_out_back(lt); alpha = int(255 * clamp01(lt * 2.2))
            ch_img = Image.new("RGBA", (int(widths[i]) + int(24 * k), int(260 * k)), (0, 0, 0, 0))
            ImageDraw.Draw(ch_img).text((int(14 * k), int(18 * k)), ch, font=f, fill=(214, 24, 48, alpha),
                stroke_width=max(3, int(3 * k)), stroke_fill=(255, 250, 240, alpha))
            nw, nh = max(1, int(ch_img.width * s)), max(1, int(ch_img.height * s))
            ch_img = ch_img.resize((nw, nh), Image.LANCZOS)
            ov.alpha_composite(ch_img, (int(x + widths[i] / 2 - nw / 2), int(335 * CH / self.CH - nh / 2)))
            x += widths[i] + 6 * k
        img.alpha_composite(ov)

    def scene_card(self, idx, t):
        CW, CH = self.CW, self.CH
        img = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        if idx < 0:
            img.paste(self.sketch.resize((CW, CH), Image.LANCZOS), (0, 0))
            return img
        st = self.starts[idx + 1]
        en = self.starts[idx + 2] if idx + 2 < len(self.starts) else self.total
        prog = clamp01((t - st) / max(0.1, en - st))
        img.paste(self.plate_crop(idx, prog), (0, 0))
        if t - st > 1.35:
            if idx not in self._word_cache:
                ov = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
                self.draw_word(ov, idx, 2.0); self._word_cache[idx] = ov
            img.alpha_composite(self._word_cache[idx])
        else:
            self.draw_word(img, idx, t - st)
        lt = (t - st) / 0.5  # fir sweep at scene start
        if 0 <= lt < 1:
            img.alpha_composite(self.fir, (int(-980 + (CW + 980) * lt), -40))
        return img


    def plate_full(self, idx, prog):
        """Scene plate covering the entire 1080x1920 frame, slow push-in."""
        k = ("full", idx, int(prog * 14))
        if k not in self._plate_cache:
            p = self.plate_src[idx]; pr = k[2] / 14
            # crop window with frame aspect, shrinking for push-in
            base_h = min(p.height, int(p.width * H / W))
            base_w = int(base_h * W / H)
            if base_w > p.width:
                base_w = p.width; base_h = int(base_w * H / W)
            scale = 1.0 - 0.09 * pr
            cw, ch = int(base_w * scale), int(base_h * scale)
            x = int((p.width - cw) / 2 + 14 * math.sin(pr * 2.2))
            y = int((p.height - ch) * 0.40 - 20 * pr)
            x = max(0, min(p.width - cw, x)); y = max(0, min(p.height - ch, y))
            self._plate_cache[k] = p.crop((x, y, x + cw, y + ch)).resize((W, H), Image.LANCZOS)
        return self._plate_cache[k]

    def scene_full(self, idx, t):
        """One scene as the full frame: plate + script line + spring word."""
        st = self.starts[idx + 1]
        en = self.starts[idx + 2] if idx + 2 < len(self.starts) else self.total
        prog = clamp01((t - st) / max(0.1, en - st))
        img = self.plate_full(idx, prog).convert("RGBA")
        if t - st > 1.35:
            key = ("wordfull", idx)
            if key not in self._word_cache:
                ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
                self.draw_word(ov, idx, 2.0, W, H); self._word_cache[key] = ov
            img.alpha_composite(self._word_cache[key])
        else:
            self.draw_word(img, idx, t - st, W, H)
        lt = (t - st) / 0.5  # fir sweep at scene start (not scene 0: hook already on it)
        if idx > 0 and 0 <= lt < 1:
            img.alpha_composite(self.fir_full, (int(-980 + (W + 980) * lt), -40))
        return img

    def render_full(self, t):
        """MAIN EDIT ONLY, full-screen. No dashboard/cards/timeline/stage."""
        starts, n = self.starts, len(self.scenes)
        if t < starts[1]:  # hook beat: first scene itself + hook line as text
            prog = clamp01(t / max(0.1, starts[1]))
            img = self.plate_full(0, prog * 0.4).convert("RGBA")
            d = ImageDraw.Draw(img, "RGBA")
            hook = self.cfg.get("hook_comment", "")
            if hook:
                a = ease_out_back(clamp01(t / 0.45))
                f = f_bold(84)
                # wrap to <=3 lines fitting frame width
                words, lines, cur = hook.split(), [], ""
                for wd in words:
                    trial = (cur + " " + wd).strip()
                    if d.textlength(trial, font=f) > W - 140 and cur:
                        lines.append(cur); cur = wd
                    else:
                        cur = trial
                if cur: lines.append(cur)
                while len(lines) > 3 and f.size > 44:
                    f = f_bold(f.size - 8)
                    words, lines, cur = hook.split(), [], ""
                    for wd in words:
                        trial = (cur + " " + wd).strip()
                        if d.textlength(trial, font=f) > W - 140 and cur:
                            lines.append(cur); cur = wd
                        else:
                            cur = trial
                    if cur: lines.append(cur)
                y = int(330 - (1 - a) * 50)
                for ln in lines:
                    tw = d.textlength(ln, font=f)
                    d.text(((W - tw) / 2, y), ln, font=f,
                           fill=(255, 255, 255, int(255 * clamp01(a))),
                           stroke_width=8, stroke_fill=(16, 20, 30, int(230 * clamp01(a))))
                    y += int(f.size * 1.18)
            return img.convert("RGB")
        idx = 0
        for i in range(n):
            if t >= starts[i + 1]:
                idx = i
        show = idx
        if idx > 0 and t - starts[idx + 1] < 0.25:
            show = idx - 1  # previous scene under first half of fir sweep
        img = self.scene_full(show, t)
        if show != idx:
            lt = (t - starts[idx + 1]) / 0.5
            img.alpha_composite(self.fir_full, (int(-980 + (W + 980) * lt), -40))
        return img.convert("RGB")

    def render(self, t):
        if not self.dashboard:
            return self.render_full(t)
        cfg, starts, total = self.cfg, self.starts, self.total
        n = len(self.scenes)
        img = self.bg.convert("RGBA")
        # --- comment hook
        p = ease_out_back(clamp01(t / 0.45)); cy = int(64 - (1 - p) * 40)
        d = self.card(img, (70, cy, 1010, cy + 142), 24)
        d.ellipse([98, cy + 30, 158, cy + 90], fill=(150, 160, 178, 255))
        d.ellipse([118, cy + 44, 138, cy + 64], fill=(40, 48, 64, 255))
        d.arc([112, cy + 58, 144, cy + 92], 200, 340, fill=(40, 48, 64, 255), width=7)
        d.text((176, cy + 26), cfg.get("hook_author", "follower"), font=f_bold(31), fill=(240, 244, 250, 255))
        d.text((330, cy + 30), "· 2h", font=f_reg(28), fill=(150, 160, 178, 255))
        hook = cfg["hook_comment"]; hf = f_reg(37)
        while d.textlength(hook, font=hf) > 740 and hf.size > 24:
            hf = f_reg(hf.size - 2)
        d.text((176, cy + 66), hook, font=hf, fill=(240, 244, 250, 255))
        d.text((176, cy + 112), "Reply", font=f_reg(25), fill=(150, 160, 178, 255))
        d.text((940, cy + 34), "♥", font=f_dv(34), fill=(200, 208, 224, 255))
        # --- chat card
        if clamp01((t - 0.55) / 0.4) > 0:
            d = self.card(img, (52, 238, 1028, 410), 24)
            d.text((82, 258), "* " + cfg.get("chat_title", "AI · CHAT"), font=f_bold(30), fill=(255, 196, 90, 255))
            d.text((880, 260), cfg.get("chat_tag", "Vox"), font=f_reg(26), fill=(150, 160, 178, 255))
            prompt = cfg["chat_prompt"]; pf = f_reg(33)
            while d.textlength(prompt, font=pf) > 570 and pf.size > 22:
                pf = f_reg(pf.size - 2)
            pw = int(d.textlength(prompt, font=pf)) + 56
            d.rounded_rectangle([998 - pw, 306, 998, 362], 16, fill=(52, 62, 82, 255))
            d.text((998 - pw + 28, 318), prompt, font=pf, fill=(240, 244, 250, 255))
            if t > 1.25:
                d.text((82, 372), "* Done ·", font=f_reg(28), fill=(210, 218, 232, 255))
                for i, chip in enumerate(["vox.mp4", "timeline"]):
                    x = 232 + i * 212
                    d.rounded_rectangle([x, 368, x + 196, 406], 10, fill=(18, 84, 52, 255))
                    d.text((x + 16, 374), chip, font=f_bold(27), fill=(140, 255, 190, 255))
                    d.text((x + 158, 372), "✓", font=f_dv(26), fill=(140, 255, 190, 255))
        # --- build checklist
        if t > 1.0:
            d = self.card(img, (52, 470, 372, 692), 22)
            d.text((78, 490), "* VOX · BUILD", font=f_bold(28), fill=(255, 196, 90, 255))
            items = [("Scenes", str(n)), ("Camera moves", str(n)), ("Voice + SFX", "")]
            for i, (lab, val) in enumerate(items):
                y = 540 + i * 50
                if t > 1.25 + i * 0.35:
                    d.rounded_rectangle([78, y, 108, y + 30], 8, fill=(20, 140, 80, 255))
                    d.text((83, y + 2), "✓", font=f_dv(22), fill=(255, 255, 255, 255))
                d.text((122, y + 1), lab, font=f_reg(27), fill=(235, 240, 248, 255))
                d.text((330, y + 1), val, font=f_reg(27), fill=(160, 170, 190, 255))
        # --- BEFORE tilted sketch card
        if t > 0.9:
            bw, bh = 300, 438
            before = Image.new("RGBA", (bw, bh), (245, 243, 238, 255))
            before.paste(self.sketch.resize((bw, bh), Image.LANCZOS), (0, 0))
            bd = ImageDraw.Draw(before, "RGBA")
            bd.rounded_rectangle([18, 16, 138, 58], 10, fill=(18, 20, 26, 255))
            bd.text((32, 24), "BEFORE", font=f_bold(25), fill=(255, 255, 255, 255))
            before = before.rotate(4, expand=True, resample=Image.BICUBIC)
            img.alpha_composite(before, (38, 726))
        # --- AFTER card (previous scene under fir sweep's first half)
        idx = -1
        for i in range(n):
            if t >= starts[i + 1]:
                idx = i
        show = idx
        if idx > 0 and t - starts[idx + 1] < 0.25:
            show = idx - 1
        if idx == 0 and t - starts[1] < 0.25:
            show = -1
        content = self.scene_card(show, t)
        if show != idx and idx >= 0:
            lt = (t - starts[idx + 1]) / 0.5
            content.alpha_composite(self.fir, (int(-980 + (self.CW + 980) * lt), -40))
        img.alpha_composite(self.shadow)
        img.paste(content, (self.CARD[0], self.CARD[1]), self.mask)
        d = ImageDraw.Draw(img, "RGBA")
        d.rounded_rectangle(self.CARD, 28, outline=(255, 255, 255, 200), width=3)
        d.rounded_rectangle([self.CARD[0] + 22, self.CARD[1] + 20,
                             self.CARD[0] + 142, self.CARD[1] + 64], 10, fill=(18, 20, 26, 235))
        d.text((self.CARD[0] + 40, self.CARD[1] + 28), "AFTER", font=f_bold(26), fill=(255, 255, 255, 255))
        pill = "* " + cfg.get("pill", "Vox Skill")
        pw = int(d.textlength(pill, font=f_bold(30))) + 48
        d.rounded_rectangle([self.CARD[2] - pw + 8, self.CARD[1] - 24,
                             self.CARD[2] + 8, self.CARD[1] + 30], 26, fill=(248, 248, 250, 255))
        d.text((self.CARD[2] - pw + 32, self.CARD[1] - 13), pill, font=f_bold(30), fill=(24, 28, 38, 255))
        # --- ready card on last scene
        last_start = starts[-1]
        if t > last_start + 0.4:
            d = self.card(img, (52, 1210, 372, 1368), 22)
            d.text((78, 1230), "* " + cfg.get("brand", "Vox"), font=f_bold(28), fill=(255, 196, 90, 255))
            d.text((300, 1232), "now", font=f_reg(24), fill=(150, 160, 178, 255))
            d.text((78, 1272), "reel.mp4 ready", font=f_bold(31), fill=(240, 244, 250, 255))
            pr = clamp01((t - last_start - 0.4) / 1.6)
            d.rounded_rectangle([78, 1322, 346, 1334], 6, fill=(60, 70, 90, 255))
            d.rounded_rectangle([78, 1322, 78 + int(268 * pr), 1334], 6, fill=(255, 150, 70, 255))
            d.text((78, 1340), "1080×1920 · 30 fps", font=f_reg(23), fill=(160, 170, 190, 255))
            if pr >= 1:
                d.text((292, 1340), "100%", font=f_bold(24), fill=(120, 255, 170, 255))
        # --- timeline
        d = self.card(img, (52, 1460, 1028, 1760), 22)
        tx0, tx1 = 150, 1000; tw = tx1 - tx0
        def tx(tt): return tx0 + tw * tt / total
        sec = 0
        while sec <= int(total):
            d.text((tx(sec) - 16, 1478), f"00:{sec:02d}", font=f_reg(21), fill=(140, 152, 175, 255))
            d.line([tx(sec), 1506, tx(sec), 1740], fill=(70, 82, 105, 90), width=1)
            sec += 2
        for lab, y in [("V4", 1518), ("V3", 1578), ("V2", 1638), ("A1", 1698)]:
            d.text((76, y + 8), lab, font=f_bold(25), fill=(170, 182, 205, 255))
        for i in range(n):
            x0 = tx(starts[i + 1])
            x1 = tx(starts[i + 2] if i + 2 < len(starts) else total - 0.4)
            active = (idx == i)
            d.rounded_rectangle([x0, 1518, x1 - 4, 1562], 8,
                fill=(235, 238, 245, 255) if active else (120, 132, 155, 255))
            wf = f_bold(23); word = self.scenes[i]["word"].upper()
            while d.textlength(word, font=wf) > (x1 - x0 - 14) and wf.size > 14:
                wf = f_bold(wf.size - 1)
            d.text(((x0 + x1 - d.textlength(word, font=wf)) / 2, 1528), word, font=wf, fill=(24, 28, 38, 255))
            d.rounded_rectangle([x0, 1578, x1 - 4, 1622], 8,
                fill=(96, 150, 230, 255) if active else (58, 92, 150, 255))
            name = self.scenes[i].get("name", f"Scene {i+1}")
            nf = f_reg(24)
            while d.textlength(name, font=nf) > (x1 - x0 - 20) and nf.size > 14:
                nf = f_reg(nf.size - 1)
            d.text((x0 + 12, 1588), name, font=nf, fill=(255, 255, 255, 255))
            if i < n - 1:
                fx0, fx1 = tx(starts[i + 2] - 0.52), tx(starts[i + 2] + 0.52)
                d.rounded_rectangle([fx0, 1638, fx1, 1682], 8, fill=(170, 180, 198, 255))
                d.text((fx0 + 8, 1648), "firs", font=f_reg(22), fill=(24, 28, 38, 255))
        d.rounded_rectangle([tx(0.15), 1698, tx(total - 0.4), 1742], 8, fill=(240, 150, 100, 255))
        d.text((tx(0.15) + 12, 1708), "voice", font=f_reg(24), fill=(60, 30, 16, 255))
        px = tx(min(t, total))
        d.line([px, 1506, px, 1746], fill=(120, 190, 255, 255), width=4)
        d.polygon([(px - 11, 1496), (px + 11, 1496), (px, 1514)], fill=(120, 190, 255, 255))
        return img.convert("RGB")

# ---------------------------------------------------------------- main
def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2:
        print(__doc__); return 2
    cfg_path, out_path = Path(args[0]).resolve(), Path(args[1]).resolve()
    no_voice = "--no-voice" in sys.argv
    stills_dir = None
    if "--stills" in sys.argv:
        stills_dir = Path(sys.argv[sys.argv.index("--stills") + 1])
    cfg = json.loads(cfg_path.read_text())
    scenes = cfg["scenes"]
    assert 2 <= len(scenes) <= 6, "use 2-6 scenes (4 reads best)"
    workdir = Path(tempfile.mkdtemp(prefix="vox-edit-"))

    voice_segs = None
    if not no_voice:
        lines = [cfg.get("intro_voice", "")] + [s.get("voice_text", "") for s in scenes]
        if any(lines):
            voice_segs = make_voice(lines, cfg.get("voice_lang", "te"), workdir)
    # timing: intro 0..starts[1], scene i starts[i+1]; voice drives durations
    if voice_segs:
        intro_dur = max(2.5, voice_segs[0][1] + 0.3)
        durs = [max(2.45, voice_segs[i + 1][1] + 0.35) for i in range(len(scenes))]
    else:
        intro_dur = 2.5; durs = [2.9] * len(scenes)
    starts = [0.0, intro_dur]
    for dur in durs[:-1]:
        starts.append(starts[-1] + dur)
    total = starts[-1] + durs[-1] + 0.3
    print(f"mode={'dashboard' if cfg.get('dashboard', False) else 'full-screen main edit'} "
          f"timing starts={ [round(s,2) for s in starts] } total={total:.2f}s "
          f"voice={'yes' if voice_segs else 'no'}", flush=True)

    vx = VoxEdit(cfg, cfg_path.parent, starts, total)
    if stills_dir:
        stills_dir.mkdir(parents=True, exist_ok=True)
        times = [1.0] + [s + 1.1 for s in starts[1:]] + [total - 0.4]
        for i, tt in enumerate(times):
            vx.render(min(tt, total - 0.05)).save(stills_dir / f"still{i}.jpg", quality=88)
        print("stills ->", stills_dir); return 0

    video_only = workdir / "video_only.mp4"
    proc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo",
        "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16",
        "-preset", "medium", str(video_only)], stdin=subprocess.PIPE)
    nframes = int(total * FPS)
    for fr in range(nframes):
        proc.stdin.write(vx.render(fr / FPS).tobytes())
        if fr % 90 == 0:
            print(fr, "/", nframes, flush=True)
    proc.stdin.close(); proc.wait()
    if proc.returncode != 0:
        print("video render failed"); return 1

    music, sfx = make_music_sfx(total, starts[1:], workdir,
        whoosh_starts=None if cfg.get('dashboard', False) else starts[2:])
    inputs = ["-i", str(video_only), "-i", str(music), "-i", str(sfx)]
    filters = ["[1:a]volume=0.9[mus]", "[2:a]volume=0.9[sfx]"]
    mix_labels = ["[mus]", "[sfx]"]
    if voice_segs:
        for i, (seg, _) in enumerate(voice_segs):
            if seg is None:
                continue
            inputs += ["-i", str(seg)]
            delay_ms = int((starts[i] + 0.15) * 1000)
            filters.append(f"[{len(mix_labels) + 1}:a]adelay={delay_ms}|{delay_ms}[v{i}]")
            mix_labels.append(f"[v{i}]")
    # normalize=0 is REQUIRED: default amix ramps level as inputs come/go
    filters.append("".join(mix_labels) +
                   f"amix=inputs={len(mix_labels)}:normalize=0,"
                   "alimiter=limit=0.95[aout]")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error"] + inputs +
        ["-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[aout]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", str(out_path)], check=True)
    print("done ->", out_path, f"({total:.1f}s)")
    return 0

if __name__ == "__main__":
    sys.exit(main())

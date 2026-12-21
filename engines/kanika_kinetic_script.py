#!/usr/bin/env python3
"""kinetic_script — script lines -> full kinetic-typography sequence.

Gap closed: TypographyEdit-style script-to-video, ours, no watermark.
WHERE TO USE: footage-free explainer / quote / hook reel; captions AS the
visual. Lines split into scenes, hero type masked-reveals with stagger,
serif-italic accent word per line, SRT export for the same timing.

API:
  split_script(text) -> [line, ...]        (sentence/line aware)
  to_srt(lines, per_line) -> str           (subtitle sidecar)
  render(cfg, t, dur)  cfg: {lines|script, accent_words, eyebrow}
Line markup: wrap accent word in *asterisks* -> Playfair italic red.
"""
import re
from PIL import ImageDraw
from engines.kanika_common import (W, H, CREAM, INK, RED, GOLD, MUTED, bg, header, footer,
                     font, tw, fit, ctext, tracked, clamp, eo, seg, masked_line)

def split_script(text):
    parts = [p.strip() for p in re.split(r"[\n]+|(?<=[.!?])\s+", text) if p.strip()]
    return parts

def to_srt(lines, per_line=2.4):
    def ts(s):
        return f"{int(s//3600):02d}:{int(s//60)%60:02d}:{s%60:06.3f}".replace(".", ",")
    return "\n\n".join(
        f"{i+1}\n{ts(i*per_line)} --> {ts((i+1)*per_line)}\n"
        f"{ln.replace('*','')}" for i, ln in enumerate(lines)) + "\n"

def _tokens(line):
    """[(word, is_accent)] from *accent* markup."""
    out = []
    for chunk in re.split(r"(\*[^*]+\*)", line):
        if not chunk: continue
        acc = chunk.startswith("*")
        for w in chunk.strip("*").split():
            out.append((w, acc))
    return out

def _wrap_tokens(d, toks, f, fa, max_w=880):
    lines, cur, cur_w = [], [], 0
    for tok in toks:
        w = tw(d, tok[0], fa if tok[1] else f)
        if cur and cur_w + 24 + w > max_w:
            lines.append(cur); cur, cur_w = [], 0
        cur_w += (24 if cur else 0) + w; cur.append((tok, w))
    if cur: lines.append(cur)
    return lines

def render(cfg, t, dur):
    lines = cfg.get("lines") or split_script(cfg.get("script", ""))
    img = bg(); header(img, cfg.get("eyebrow", "Kinetic script"), cfg.get("index", "02"))
    d = ImageDraw.Draw(img)
    per = dur / max(1, len(lines))
    idx = min(len(lines) - 1, int(t / per)); lt = t - idx * per
    toks = _tokens(lines[idx])
    plain = " ".join(w for w, _ in toks)
    f = fit(d, plain.upper(), 920, 196, "anton")
    if len(plain) > 26: f = fit(d, plain.upper(), 920, 132, "anton")
    fa = font(int(f.size * 0.94), "playfair")
    wrapped = _wrap_tokens(d, toks, f, fa)
    lh = int(f.size * 1.16)
    y0 = H / 2 - lh * (len(wrapped) - 1) / 2 - 60
    # scene counter dots (quiet, bottom-centre above footer)
    for i in range(len(lines)):
        cx = W/2 + (i - (len(lines) - 1) / 2) * 34
        d.ellipse([cx - 6, 1560 - 6, cx + 6, 1560 + 6],
                  fill=RED if i == idx else (205, 195, 172))
    word_i = 0
    for li, line in enumerate(wrapped):
        total = sum(w for _, w in line) + 24 * (len(line) - 1)
        x = W / 2 - total / 2
        for (word, acc), wch in line:
            p = seg(lt, 0.15 + word_i * 0.13, 0.5)
            ff = fa if acc else f
            col = RED if acc else INK
            disp = word if acc else word.upper()
            # masked rise per word
            from PIL import Image
            b = d.textbbox((0, 0), disp, font=ff)
            ww, hh = b[2] - b[0], b[3] - b[1]
            layer = Image.new("RGBA", (ww + 28, hh + 28), (0, 0, 0, 0))
            ld = ImageDraw.Draw(layer)
            ld.text((14 - b[0], 14 - b[1] + (1 - eo(p)) * 54), disp,
                    font=ff, fill=col + (255,))
            img.paste(layer, (int(x - 14), int(y0 + li * lh - hh / 2 - 14)), layer)
            x += wch + 24; word_i += 1
    # gold hairline grows under the block
    p = eo(seg(lt, 0.5, 0.9))
    d.line([W/2 - 130 * p, y0 + lh * len(wrapped) + 30,
            W/2 + 130 * p, y0 + lh * len(wrapped) + 30], fill=GOLD, width=4)
    footer(img, "script → scenes · srt included")
    return img

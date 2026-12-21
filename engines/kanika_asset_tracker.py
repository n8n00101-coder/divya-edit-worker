#!/usr/bin/env python3
"""asset_tracker — license / attribution tracker for the sourcing pipeline.

Gap closed: stock/SFX/fonts/icons sourcing had no credit ledger (AUDIT.md
gap 4). Clean-free first (Pixabay/Coverr/Mixkit/Google Fonts/unDraw);
anything attribution-required or per-file-license gets a row BEFORE use.
WHERE TO USE: every time an external asset enters an edit — log it, then
`credits` prints the exact description-box credit block.

CLI:
  python3 asset_tracker.py add --name "city aerial" --kind stock-video \
      --source Pixabay --license "Pixabay License" --attribution "" \
      --url https://... --used-in "reel-2026-12-20 scene 2"
  python3 asset_tracker.py list [--kind sfx]
  python3 asset_tracker.py credits          # paste-ready credit block
  python3 asset_tracker.py check            # flags risky rows
Ledger: assets.json beside this file (override --file / $ASSET_LEDGER).
Schema per row: id, name, kind, source, license, attribution, url,
                where_used[], added (ISO date), commercial_ok (bool|null)
"""
import argparse, json, os, sys, datetime

KINDS = ["stock-video", "stock-image", "music", "sfx", "vfx-overlay",
         "icon", "illustration", "font", "template", "mockup", "other"]
# Licenses that must never ship in monetized work without re-checking.
RISKY = ("nc", "non-commercial", "noncommercial", "personal",
         "unverified", "unknown", "editorial")
DEFAULT_FILE = os.environ.get(
    "ASSET_LEDGER",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets.json"))

def load(path=DEFAULT_FILE):
    if not os.path.exists(path): return {"version": 1, "assets": []}
    with open(path) as fh: return json.load(fh)

def save(data, path=DEFAULT_FILE):
    with open(path, "w") as fh: json.dump(data, fh, indent=2, ensure_ascii=False)

def add(path=DEFAULT_FILE, **kw):
    data = load(path)
    row = {"id": f"A{len(data['assets'])+1:03d}",
           "added": datetime.date.today().isoformat(),
           "where_used": [kw.pop("used_in")] if kw.get("used_in") else [],
           "commercial_ok": None}
    row.update({k: kw.get(k, "") for k in
                ("name", "kind", "source", "license", "attribution", "url")})
    lic = row["license"].lower()
    row["commercial_ok"] = not any(r in lic for r in RISKY)
    data["assets"].append(row); save(data, path)
    return row

def credits(path=DEFAULT_FILE):
    lines = []
    for a in load(path)["assets"]:
        if a.get("attribution"):
            lines.append(f"{a['name']} — {a['attribution']}"
                         + (f" ({a['url']})" if a.get("url") else ""))
    return "\n".join(lines) if lines else "(no attribution required)"

def check(path=DEFAULT_FILE):
    bad = []
    for a in load(path)["assets"]:
        if a.get("commercial_ok") is False:
            bad.append(f"{a['id']} {a['name']}: license '{a['license']}' "
                       f"from {a['source']} — verify before monetized use")
        if not a.get("license"):
            bad.append(f"{a['id']} {a['name']}: no license recorded")
    return bad

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--file", default=DEFAULT_FILE)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("add")
    for f in ("name", "source", "license"):
        a.add_argument(f"--{f}", required=True)
    a.add_argument("--kind", default="other", choices=KINDS)
    a.add_argument("--attribution", default="")
    a.add_argument("--url", default="")
    a.add_argument("--used-in", default="")
    lst = sub.add_parser("list"); lst.add_argument("--kind", default="")
    sub.add_parser("credits"); sub.add_parser("check")
    args = ap.parse_args(argv)
    if args.cmd == "add":
        row = add(args.file, name=args.name, kind=args.kind, source=args.source,
                  license=args.license, attribution=args.attribution,
                  url=args.url, used_in=args.used_in)
        print(f"added {row['id']} {row['name']} "
              f"(commercial_ok={row['commercial_ok']})")
    elif args.cmd == "list":
        for r in load(args.file)["assets"]:
            if args.kind and r["kind"] != args.kind: continue
            print(f"{r['id']} [{r['kind']}] {r['name']} — {r['source']} / "
                  f"{r['license']}" + (f" / credit: {r['attribution']}"
                                       if r["attribution"] else ""))
    elif args.cmd == "credits":
        print(credits(args.file))
    elif args.cmd == "check":
        bad = check(args.file)
        print("\n".join(bad) if bad else "all rows clean for commercial use")
        return 1 if bad else 0
    return 0

# ---- proof-scene renderer (ledger as an elegant on-screen list) ----
def render(cfg, t, dur):
    from PIL import ImageDraw
    from engines.kanika_common import (W, H, CREAM, INK, RED, GOLD, MUTED, LINE, bg,
                         header, footer, font, ctext, tracked, eo, seg, mix)
    import animated_icons
    rows = cfg.get("rows", [
        ("stock-video", "Pixabay", "free · no credit"),
        ("music / sfx", "Mixkit", "free · no credit"),
        ("icons", "drawn in-house", "ours · no credit"),
        ("fonts", "Google Fonts", "OFL · no credit"),
        ("illustration", "unDraw", "free · no credit"),
    ])
    img = bg(); header(img, cfg.get("eyebrow", "Asset tracker"), cfg.get("index", "07"))
    d = ImageDraw.Draw(img)
    ctext(d, W/2, 420, "EVERY ASSET,", font(100, "anton"), INK)
    ctext(d, W/2, 536, "credited.", font(96, "playfair"), RED)
    y = 780
    for i, (kind, source, lic) in enumerate(rows):
        p = eo(seg(t, 0.6 + i * 0.55, 0.6))
        if p > 0:
            col = lambda c: mix(CREAM, c, p)
            tick = animated_icons.draw_icon("check", 64, seg(t, 0.6 + i*0.55, 0.8))
            img.paste(tick, (110, int(y - 32 + (1-p)*30)), tick)
            tracked(d, 215, y - 26 + (1-p)*30, kind.upper(),
                    font(30, "montserrat"), col(INK), 4)
            tracked(d, 215, y + 24 + (1-p)*30, f"{source} — {lic}",
                    font(28, "playfair"), col(MUTED), 1)
            d.line([110, y + 72, W - 110, y + 72], fill=LINE, width=2)
        y += 168
    p = eo(seg(t, 0.6 + len(rows) * 0.55, 0.6))
    if p > 0:
        tracked(d, W/2, y + 40, "CREDITS BLOCK AUTO-GENERATED",
                font(26, "montserrat"), mix(CREAM, GOLD, p), 7, "center")
    footer(img, "source · license · attribution · where used")
    return img

if __name__ == "__main__":
    sys.exit(main())

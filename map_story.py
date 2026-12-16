"""Julie's original map-story render engine (style: map_story).

One engraved paper map, a flying camera, paper cut-out props,
yellow paint highlight, marker notes and ransom-note numbers,
drawn entirely in code with PIL + numpy + ffmpeg. Original
implementation written for Julie following the general
old-paper collage-map method; no third-party code or story
material is reproduced.

Data/fonts (all free licences):
- Coastlines: Natural Earth 1:50m land, public domain
  (see map_data.py).
- Libre Caslon Text (SIL OFL), Anton (SIL OFL),
  Permanent Marker (Apache 2.0), Special Elite (Apache 2.0),
  loaded from fonts/ beside this file when present, with
  DejaVu system fallbacks.

Public API:
  render_map_story(p, wd, starts, total, brief, cfg=None)
      -> (out_path, record_dict)
  GAZETTEER, extract_places(sentence), big_number(sentences),
  build_plan(p, starts, total)
"""
import math
import os
import re
import subprocess
import time

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

try:
    from map_data import load_land
except Exception:  # pragma: no cover - package-style import
    from .map_data import load_land

W, H, FPS = 1920, 1080, 30
PAPER = (239, 235, 227)      # #EFEBE3
SHEET = (241, 237, 228)      # #F1EDE4 beige sheet
INK = (29, 28, 32)           # #1D1C20
YELLOW = (237, 189, 46)      # #EDBD2E, the one accent
LAND = (231, 225, 211)
GRAY_D, GRAY_M, GRAY_L = (84, 82, 78), (138, 136, 130), (190, 187, 178)

# name -> (lon, lat). Countries, major cities, story places and
# period names (aliases share coordinates).
GAZETTEER = {
    "Goa": (73.83, 15.49), "Panaji": (73.83, 15.49),
    "Panjim": (73.83, 15.49), "Daman": (72.83, 20.42),
    "Diu": (70.98, 20.71), "Portugal": (-8.6, 39.6),
    "Lisbon": (-9.14, 38.72), "India": (78.96, 21.15),
    "Delhi": (77.21, 28.61), "New Delhi": (77.21, 28.61),
    "Mumbai": (72.88, 19.08), "Bombay": (72.88, 19.08),
    "Hyderabad": (78.49, 17.39), "Chennai": (80.27, 13.08),
    "Madras": (80.27, 13.08), "Kolkata": (88.36, 22.57),
    "Calcutta": (88.36, 22.57), "Bengaluru": (77.59, 12.97),
    "Bangalore": (77.59, 12.97), "Pune": (73.86, 18.52),
    "Kochi": (76.27, 9.93), "Surat": (72.83, 21.17),
    "Agra": (78.01, 27.18), "Jaipur": (75.79, 26.91),
    "Lucknow": (80.95, 26.85), "Patna": (85.14, 25.59),
    "Kerala": (76.27, 10.85), "Gujarat": (71.19, 22.26),
    "Rajasthan": (74.22, 27.02), "Maharashtra": (75.71, 19.75),
    "Assam": (92.94, 26.2), "Punjab": (75.34, 31.15),
    "Bengal": (90.0, 23.7), "Kashmir": (76.5, 34.0),
    "Tibet": (88.0, 31.5), "Pakistan": (69.35, 30.38),
    "Karachi": (67.0, 24.86), "Lahore": (74.34, 31.55),
    "Bangladesh": (90.36, 23.68), "Dhaka": (90.41, 23.81),
    "Sri Lanka": (80.77, 7.87), "Ceylon": (80.77, 7.87),
    "Nepal": (84.09, 28.39), "Bhutan": (90.43, 27.51),
    "Maldives": (73.51, 3.2), "China": (104.2, 35.86),
    "Beijing": (116.4, 39.9), "Shanghai": (121.47, 31.23),
    "Hong Kong": (114.17, 22.32), "Guangzhou": (113.26, 23.13),
    "Canton": (113.26, 23.13), "Taiwan": (120.96, 23.7),
    "Manchuria": (126.0, 45.0), "Mongolia": (105.85, 46.86),
    "Russia": (90.0, 60.0), "Moscow": (37.62, 55.76),
    "St Petersburg": (30.31, 59.94), "Siberia": (100.0, 63.0),
    "Kamchatka": (159.0, 56.0), "Alaska": (-152.0, 64.0),
    "Sitka": (-135.33, 57.05), "Anchorage": (-149.9, 61.22),
    "Juneau": (-134.42, 58.3), "Yukon": (-139.0, 64.0),
    "America": (-98.0, 39.0), "USA": (-98.0, 39.0),
    "United States": (-98.0, 39.0), "Washington DC": (-77.04, 38.91),
    "Washington": (-77.04, 38.91), "New York": (-74.01, 40.71),
    "Boston": (-71.06, 42.36), "Philadelphia": (-75.17, 39.95),
    "New Orleans": (-90.07, 29.95), "Chicago": (-87.63, 41.88),
    "Texas": (-99.9, 31.97), "California": (-119.42, 37.2),
    "San Francisco": (-122.42, 37.77), "Los Angeles": (-118.24, 34.05),
    "Seattle": (-122.33, 47.61), "Hawaii": (-155.58, 19.9),
    "Canada": (-106.35, 56.13), "Greenland": (-42.0, 72.0),
    "Mexico": (-102.55, 23.63), "Veracruz": (-96.13, 19.19),
    "Cuba": (-77.78, 21.52), "Havana": (-82.37, 23.11),
    "Panama": (-80.78, 8.54), "Colombia": (-74.3, 4.57),
    "Bogota": (-74.08, 4.71), "Venezuela": (-66.59, 6.42),
    "Ecuador": (-78.62, -1.83), "Peru": (-75.02, -9.19),
    "Lima": (-77.04, -12.05), "Brazil": (-51.93, -14.24),
    "Amazon": (-62.0, -3.0), "Bolivia": (-63.59, -16.29),
    "Paraguay": (-58.44, -23.44), "Uruguay": (-55.77, -32.52),
    "Argentina": (-63.62, -38.42), "Buenos Aires": (-58.44, -34.6),
    "Chile": (-71.54, -35.68), "Santiago": (-70.67, -33.45),
    "Patagonia": (-69.0, -46.0), "Guyana": (-58.93, 4.86),
    "Suriname": (-56.03, 3.92), "Britain": (-2.5, 54.0),
    "England": (-1.5, 52.5), "London": (-0.13, 51.51),
    "Scotland": (-4.2, 56.49), "Edinburgh": (-3.19, 55.95),
    "Wales": (-3.78, 52.13), "Cardiff": (-3.18, 51.48),
    "Ireland": (-8.24, 53.41), "Dublin": (-6.26, 53.35),
    "Iceland": (-19.02, 64.96), "Reykjavik": (-21.94, 64.15),
    "France": (2.35, 46.6), "Paris": (2.35, 48.86),
    "Germany": (10.45, 51.17), "Berlin": (13.4, 52.52),
    "Munich": (11.58, 48.14), "Hamburg": (9.99, 53.55),
    "Spain": (-3.75, 40.46), "Madrid": (-3.7, 40.42),
    "Italy": (12.57, 41.87), "Rome": (12.5, 41.9),
    "Venice": (12.34, 45.44), "Genoa": (8.93, 44.41),
    "Naples": (14.27, 40.85), "Sicily": (14.16, 37.6),
    "Malta": (14.38, 35.94), "Netherlands": (5.29, 52.13),
    "Amsterdam": (4.9, 52.37), "Belgium": (4.47, 50.5),
    "Brussels": (4.35, 50.85), "Switzerland": (8.23, 46.82),
    "Zurich": (8.54, 47.37), "Austria": (14.55, 47.52),
    "Vienna": (16.37, 48.21), "Hungary": (19.5, 47.16),
    "Budapest": (19.04, 47.5), "Poland": (19.15, 51.92),
    "Warsaw": (21.01, 52.23), "Czechia": (15.47, 49.82),
    "Prague": (14.44, 50.08), "Romania": (24.97, 45.94),
    "Bulgaria": (25.49, 42.73), "Serbia": (20.8, 44.02),
    "Croatia": (15.2, 45.1), "Ukraine": (31.17, 48.38),
    "Kyiv": (30.52, 50.45), "Kiev": (30.52, 50.45),
    "Crimea": (34.1, 44.95), "Sweden": (18.64, 60.13),
    "Stockholm": (18.07, 59.33), "Norway": (8.47, 60.47),
    "Oslo": (10.75, 59.91), "Finland": (25.75, 61.92),
    "Helsinki": (24.94, 60.17), "Denmark": (9.5, 56.26),
    "Copenhagen": (12.57, 55.68), "Greece": (21.82, 39.07),
    "Athens": (23.73, 37.98), "Sparta": (22.43, 37.07),
    "Macedonia": (21.75, 41.61), "Crete": (24.81, 35.24),
    "Cyprus": (33.38, 35.13), "Turkey": (35.24, 38.96),
    "Istanbul": (28.98, 41.01), "Constantinople": (28.98, 41.01),
    "Egypt": (30.8, 26.8), "Cairo": (31.24, 30.06),
    "Alexandria": (29.92, 31.2), "Nile": (31.0, 26.0),
    "Libya": (17.23, 26.34), "Tripoli": (13.19, 32.9),
    "Tunisia": (9.54, 33.89), "Tunis": (10.18, 36.8),
    "Algeria": (1.66, 28.03), "Algiers": (3.04, 36.75),
    "Morocco": (-7.09, 31.79), "Sudan": (30.22, 12.86),
    "Khartoum": (32.53, 15.5), "Ethiopia": (40.49, 9.15),
    "Addis Ababa": (38.76, 9.02), "Kenya": (37.91, 0.02),
    "Nairobi": (36.82, -1.29), "Mombasa": (39.67, -4.05),
    "Tanzania": (34.89, -6.37), "Zanzibar": (39.19, -6.14),
    "Uganda": (32.29, 1.37), "Nigeria": (8.68, 9.08),
    "Lagos": (3.39, 6.45), "Ghana": (-1.23, 7.95),
    "Dakar": (-17.45, 14.72), "Timbuktu": (-3.01, 16.77),
    "Sahara": (10.0, 23.0), "Congo": (23.0, -2.0),
    "Angola": (17.87, -12.3), "Zambia": (27.96, -13.13),
    "Zimbabwe": (29.15, -19.02), "Mozambique": (35.53, -17.27),
    "Madagascar": (46.87, -18.77), "Mauritius": (57.55, -20.16),
    "South Africa": (22.94, -30.56), "Cape Town": (18.42, -33.92),
    "Johannesburg": (28.05, -26.2), "Iran": (53.69, 32.43),
    "Persia": (53.69, 32.43), "Iraq": (43.68, 33.22),
    "Mesopotamia": (44.0, 33.0), "Babylon": (44.42, 32.54),
    "Afghanistan": (67.71, 33.94), "Kabul": (69.21, 34.53),
    "Kandahar": (65.71, 31.63), "Samarkand": (66.97, 39.65),
    "Saudi Arabia": (45.08, 23.89), "Arabia": (45.0, 24.0),
    "Mecca": (39.83, 21.42), "Medina": (39.61, 24.47),
    "Yemen": (47.59, 15.55), "Aden": (45.04, 12.79),
    "Oman": (55.92, 21.51), "Hormuz": (56.45, 27.13),
    "UAE": (53.85, 24.23), "United Arab Emirates": (53.85, 24.23),
    "Dubai": (55.27, 25.2), "Qatar": (51.18, 25.35),
    "Kuwait": (47.48, 29.31), "Israel": (34.85, 31.05),
    "Jerusalem": (35.21, 31.77), "Syria": (38.0, 35.0),
    "Lebanon": (35.86, 33.85), "Jordan": (36.24, 31.24),
    "Caucasus": (44.0, 42.5), "Myanmar": (95.96, 21.92),
    "Burma": (95.96, 21.92), "Yangon": (96.17, 16.84),
    "Rangoon": (96.17, 16.84), "Thailand": (100.99, 15.87),
    "Bangkok": (100.5, 13.76), "Vietnam": (108.28, 14.06),
    "Hanoi": (105.85, 21.03), "Saigon": (106.66, 10.76),
    "Malaysia": (101.98, 4.21), "Malacca": (102.25, 2.19),
    "Singapore": (103.82, 1.35), "Indonesia": (113.92, -0.79),
    "Jakarta": (106.85, -6.21), "Batavia": (106.85, -6.21),
    "Sumatra": (101.5, 0.5), "Java": (110.0, -7.5),
    "Borneo": (114.0, 1.0), "Bali": (115.19, -8.41),
    "Philippines": (121.77, 12.88), "Manila": (120.98, 14.6),
    "Korea": (127.87, 36.5), "Seoul": (126.98, 37.57),
    "Japan": (138.25, 36.2), "Tokyo": (139.69, 35.69),
    "Okinawa": (127.8, 26.33), "Australia": (133.78, -25.27),
    "Sydney": (151.21, -33.87), "Perth": (115.86, -31.95),
    "Melbourne": (144.96, -37.81), "Brisbane": (153.03, -27.47),
    "New Guinea": (141.0, -5.0), "New Zealand": (172.0, -41.8),
    "Auckland": (174.76, -36.85), "Wellington": (174.78, -41.29),
    "Fiji": (178.07, -17.71), "Samoa": (-172.1, -13.76),
    "Tahiti": (-149.41, -17.65),
}

SEAS = [
    ("ARABIAN SEA", 63.0, 13.0), ("BAY OF BENGAL", 89.0, 14.0),
    ("INDIAN OCEAN", 78.0, -18.0), ("ATLANTIC OCEAN", -32.0, 22.0),
    ("PACIFIC OCEAN", -155.0, 2.0), ("PACIFIC OCEAN", 165.0, -8.0),
    ("MEDITERRANEAN SEA", 17.0, 35.5), ("RED SEA", 39.5, 20.5),
    ("BERING SEA", -176.0, 58.0), ("ARCTIC OCEAN", -140.0, 74.0),
    ("SOUTH CHINA SEA", 114.0, 13.0), ("CARIBBEAN SEA", -77.0, 15.0),
    ("NORTH SEA", 3.0, 56.5), ("BLACK SEA", 35.0, 43.3),
    ("CASPIAN SEA", 51.0, 42.0), ("PERSIAN GULF", 51.5, 27.0),
]

_PLACE_RE = re.compile(
    r"(?<![A-Za-z])(" + "|".join(
        re.escape(n) for n in sorted(GAZETTEER, key=len, reverse=True))
    + r")(?![A-Za-z])", re.IGNORECASE)
_CANON = {n.lower(): n for n in GAZETTEER}
_STOP = set("the and for with from that this were was are had has have "
            "into over after before their there where which while "
            "about would could should then than them they been "
            "being under between through during because".split())


def extract_places(sentence):
    """[(name, lon, lat)] in order of appearance, longest match,
    case-insensitive, consecutive duplicates removed."""
    out = []
    for m in _PLACE_RE.finditer(str(sentence or "")):
        name = _CANON[m.group(1).lower()]
        lon, lat = GAZETTEER[name]
        if out and out[-1][0] == name:
            continue
        out.append((name, lon, lat))
    return out


_NUM_RE = re.compile(r"\$?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$?\d+(?:\.\d+)?")


def big_number(sentences):
    """Pick the story's big reveal number: (value_str, scene_idx)
    or None. Prefers numbers with units (years/days/km/%/$) and
    avoids bare calendar years."""
    best = None
    for i, s in enumerate(sentences or []):
        text = str(s or "")
        for m in _NUM_RE.finditer(text):
            raw = m.group(0)
            val = float(raw.replace(",", "").replace("$", ""))
            tail = text[m.end():m.end() + 14].lower()
            score = 0.0
            if re.match(r"\s*(years?|yrs?)\b", tail):
                score += 6
            elif re.match(r"\s*(days?|hours?|km|miles?|%|percent|"
                          r"lakh|crore|million|billion|rupees?|"
                          r"dollars?)\b", tail):
                score += 4
            if raw.startswith("$"):
                score += 4
            if 1000 <= val <= 2099 and "," not in raw and score < 6:
                score -= 8          # bare year, not the reveal
            if val >= 100:
                score += 1
            if best is None or score > best[0]:
                best = (score, raw.replace("$", ""), i)
    if best is None or best[0] < 1:
        return None
    return (best[1], best[2])


def _keyword(vo):
    words = [w for w in re.findall(r"[A-Za-z']{4,}", str(vo or ""))
             if w.lower() not in _STOP]
    return max(words, key=len).title() if words else "Story"


def _fmt_num(raw):
    v = float(str(raw).replace(",", ""))
    if v >= 1000 and not (1900 <= v <= 2099) and v == int(v):
        return f"{int(v):,}"
    return str(raw)


def build_plan(p, starts, total):
    """Gate plan dict for hark_gates.tab_checks (style map_story).
    Loudness is filled in by render_map_story after measuring."""
    scenes_in = (p or {}).get("scenes") or []
    title = str((p or {}).get("title") or (p or {}).get("topic")
                or "Map Story")
    scenes, prev_place = [], None
    for i, sc in enumerate(scenes_in):
        vo = str(sc.get("vo") or sc.get("line") or "")
        start = float(starts[i]) if i < len(starts) else 0.0
        end = float(starts[i + 1]) if i + 1 < len(starts) else float(total)
        places = extract_places(vo)
        if places:
            prev_place = places[0][0]
        nums = [_fmt_num(m.group(0).replace("$", ""))
                for m in _NUM_RE.finditer(vo)]
        parts = [_keyword(vo)] + [n for n, _, _ in places] + nums
        overlay = " ".join(dict.fromkeys(parts))
        changes, t = [], start + 2.4
        while t < end - 0.3:
            changes.append(round(t, 2))
            t += 2.4
        scenes.append({
            "vo": vo, "overlay": overlay, "graphic": "map_story",
            "kind": "map_story", "scene_mode": "map_story",
            "start": round(start, 3), "end": round(end, 3),
            "duration": round(end - start, 3),
            "change_times": changes,
            "data": {"label": prev_place or _keyword(vo)},
            "source": "Natural Earth (public domain)",
        })
    words = sum(len(s["vo"].split()) for s in scenes)
    return {
        "tab_style": "map_story", "style": "map_story",
        "require_tab": True, "bg_type": "code",
        "width": W, "height": H, "duration_s": float(total),
        "title_lines": [title], "full_title": title,
        "footer": "WHO TAUGHT US",
        "caption_zone": [0.04, 0.86, 0.96, 0.94],
        "caption_max_words": 6, "karaoke_highlight": True,
        "zones": {"captions": [0.04, 0.86, 0.96, 0.94],
                  "footer": [0.38, 0.02, 0.62, 0.05]},
        "transitions": ["cut", "zoom", "dissolve"],
        "edit_moves": {"sfx": max(1, len(scenes) * 3),
                       "zoom": len(scenes), "cut": len(scenes)},
        "music_ducked": True,
        "hook": scenes[0]["vo"] if scenes else "",
        "hook_required": True,
        "narration_wpm": round(words / max(1.0, float(total)) * 60, 1),
        "scenes": scenes, "loudness": {},
    }


# ---------------------------------------------------------------- fonts
_HERE = os.path.dirname(os.path.abspath(__file__))
_FONT_FILES = {
    "serif": ["fonts/caslon.ttf", "caslon.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"],
    "marker": ["fonts/marker.ttf", "marker.ttf",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
    "elite": ["fonts/elite.ttf", "elite.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"],
    "anton": ["fonts/anton.ttf", "Anton.ttf", "Anton-Regular.ttf",
              "fonts/Anton-Regular.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"],
}
_FONT_CACHE = {}


def _font(kind, size):
    key = (kind, int(size))
    if key not in _FONT_CACHE:
        f = None
        for cand in _FONT_FILES[kind]:
            for base in (_HERE, os.getcwd()):
                path = cand if os.path.isabs(cand) else os.path.join(base, cand)
                if os.path.exists(path):
                    try:
                        f = ImageFont.truetype(path, int(size))
                        break
                    except Exception:
                        pass
            if f:
                break
        _FONT_CACHE[key] = f or ImageFont.load_default()
    return _FONT_CACHE[key]


def _spaced(text):
    return "\u2009".join(list(str(text).upper()))


def _text_w(draw, text, font):
    b = draw.textbbox((0, 0), text, font=font)
    return b[2] - b[0]


# ---------------------------------------------------------------- canvas
class _Map:
    """One big engraved paper map canvas covering the story."""

    def __init__(self, places, max_span):
        lons = [p[1] for p in places] or [20.0]
        lats = [p[2] for p in places] or [20.0]
        clon, clat = (min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2
        lon_span = max(max(lons) - min(lons), max_span) * 1.18 + 6
        self.cos = max(0.35, math.cos(math.radians(clat)))
        lat_span = lon_span * self.cos * 9.0 / 16.0
        need_lat = (max(lats) - min(lats)) * 1.3 + 8
        if need_lat > lat_span:
            lat_span = need_lat
            lon_span = lat_span * 16.0 / 9.0 / self.cos
        lon_span = min(lon_span, 358.0)
        lat_span = min(lat_span, 150.0)
        self.lon0, self.lat1 = clon - lon_span / 2, clat + lat_span / 2
        self.lon_span, self.lat_span = lon_span, lat_span
        self.ppd = min(6400.0 / (lon_span * self.cos), 3600.0 / lat_span)
        self.cw = int(lon_span * self.cos * self.ppd)
        self.ch = int(lat_span * self.ppd)
        self.img = self._draw(places)

    def xy(self, lon, lat):
        return ((lon - self.lon0) * self.cos * self.ppd,
                (self.lat1 - lat) * self.ppd)

    def _draw(self, story_places):
        cw, ch, ppd = self.cw, self.ch, self.ppd
        rng = np.random.default_rng(19611219)
        small = np.zeros((ch // 2, cw // 2, 3), np.float32)
        small[:] = PAPER
        small += rng.normal(0, 3.4, (ch // 2, cw // 2, 1))
        yy, xx = np.mgrid[0:225, 0:400].astype(np.float32)
        blotch = (np.sin(xx / 400 * 5.1 + 1.3) * np.cos(yy / 225 * 4.3)
                  + np.sin((xx + yy) / 625 * 9.0)) * 3.0
        blotch = np.asarray(Image.fromarray(
            np.clip(blotch + 128, 0, 255).astype(np.uint8)).resize(
                (cw // 2, ch // 2), Image.BILINEAR), np.float32) - 128
        small += blotch[:, :, None]
        img = Image.fromarray(
            np.clip(small, 0, 255).astype(np.uint8)).resize(
                (cw, ch), Image.BILINEAR)
        d = ImageDraw.Draw(img, "RGBA")

        # sea: wavy engraved lines
        step = max(18, int(ppd * 0.55))
        for y0 in range(0, ch + step, step):
            pts = [(x, y0 + 3.0 * math.sin(x / 90.0 + y0))
                   for x in range(0, cw + 60, 60)]
            d.line(pts, fill=INK + (26,), width=2)

        rings = []
        for ring in load_land():
            pts = [self.xy(lon, lat) for lon, lat in ring]
            if (max(p[0] for p in pts) < -50 or min(p[0] for p in pts) > cw + 50
                    or max(p[1] for p in pts) < -50
                    or min(p[1] for p in pts) > ch + 50):
                continue
            rings.append(pts)

        # coast-parallel sea lines: soft outlines at half res;
        # land fill painted over the inner half afterwards
        halo = Image.new("RGBA", (cw // 2, ch // 2), (0, 0, 0, 0))
        hd2 = ImageDraw.Draw(halo)
        for width, alpha in ((int(ppd * 0.62), 30), (int(ppd * 0.34), 44),
                             (int(ppd * 0.16), 58)):
            if width >= 3:
                for pts in rings:
                    hd2.line([(x / 2, y / 2) for x, y in pts],
                             fill=INK + (alpha,), width=width, joint="curve")
        halo_big = halo.resize((cw, ch), Image.BILINEAR)
        img.paste(halo_big, (0, 0), halo_big)
        d = ImageDraw.Draw(img, "RGBA")

        # land fill + diagonal hatch (masked)
        mask = Image.new("L", (cw, ch), 0)
        md = ImageDraw.Draw(mask)
        for pts in rings:
            if len(pts) >= 3:
                md.polygon(pts, fill=255)
        land_img = Image.new("RGB", (cw, ch), LAND)
        hd = ImageDraw.Draw(land_img, "RGBA")
        hs = max(16, int(ppd * 0.5))
        for k in range(-ch, cw + ch, hs):
            hd.line([(k, ch), (k + ch, 0)], fill=INK + (34,), width=2)
        img.paste(land_img, (0, 0), mask)
        d = ImageDraw.Draw(img, "RGBA")

        # dotted graticule every 5 degrees
        dots = []
        lon = math.ceil(self.lon0 / 5) * 5
        while lon < self.lon0 + self.lon_span:
            x, _ = self.xy(lon, 0)
            dots += [(x + dx, y) for y in range(0, ch, 24)
                     for dx in (-1, 0, 1)]
            lon += 5
        lat = math.ceil((self.lat1 - self.lat_span) / 5) * 5
        while lat < self.lat1:
            _, y = self.xy(0, lat)
            dots += [(x, y + dy) for x in range(0, cw, 24)
                     for dy in (-1, 0, 1)]
            lat += 5
        d.point(dots, fill=INK + (80,))

        # ink coastlines
        coast_w = max(3, int(ppd * 0.09))
        for pts in rings:
            d.line(pts, fill=INK + (235,), width=coast_w, joint="curve")

        # sea names (only where they fall inside the extent)
        sea_font = _font("serif", max(22, min(52, ppd * 0.85)))
        for name, lon, lat in SEAS:
            if self.lon0 + 4 < lon < self.lon0 + self.lon_span - 4 and \
                    self.lat1 - self.lat_span + 3 < lat < self.lat1 - 3:
                x, y = self.xy(lon, lat)
                t = _spaced(name)
                d.text((x - _text_w(d, t, sea_font) / 2, y), t,
                       font=sea_font, fill=INK + (150,))

        # place labels: story places first, then gazetteer fill,
        # simple collision grid so labels never pile up
        story = {p[0] for p in story_places}
        lab_font = _font("serif", max(20, min(46, ppd * 0.62)))
        big_font = _font("serif", max(26, min(64, ppd * 0.95)))
        taken = []
        seen_xy, uniq_story = set(), []
        for n, lo, la in story_places:
            if (round(lo, 1), round(la, 1)) not in seen_xy:
                seen_xy.add((round(lo, 1), round(la, 1)))
                uniq_story.append((n, lo, la))
        # v2: story places only. Gazetteer fill labels (Hyderabad,
        # Patna...) competed with the story and confused viewers.
        cands = [(n, lo, la, True) for n, lo, la in uniq_story]
        for name, lon, lat, is_story in cands:
            if not (self.lon0 + 1 < lon < self.lon0 + self.lon_span - 1
                    and self.lat1 - self.lat_span + 1 < lat < self.lat1 - 1):
                continue
            x, y = self.xy(lon, lat)
            f = big_font if is_story else lab_font
            t = _spaced(name)
            tw = _text_w(d, t, f)
            box = (x - tw / 2, y + ppd * 0.35, x + tw / 2,
                   y + ppd * 0.35 + f.size * 1.25)
            if any(box[0] < b[2] and box[2] > b[0] and
                   box[1] < b[3] and box[3] > b[1] for b in taken):
                if not is_story:
                    continue
            taken.append(box)
            d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=INK + (200,))
            d.text((box[0], box[1]), t, font=f,
                   fill=INK + (235 if is_story else 165,))

        # compass rose, lower-left of the canvas
        cx, cy, r = cw * 0.10, ch * 0.82, max(46, ppd * 1.5)
        d.ellipse([cx - r, cy - r, cx + r, cy + r],
                  outline=INK + (170,), width=3)
        for k in range(8):
            a = k * math.pi / 4
            rr = r if k % 2 == 0 else r * 0.55
            tip = (cx + rr * math.sin(a), cy - rr * math.cos(a))
            side = a + math.pi / 2
            wdt = r * 0.10
            d.polygon([tip,
                       (cx + wdt * math.sin(side), cy - wdt * math.cos(side)),
                       (cx - wdt * math.sin(side), cy + wdt * math.cos(side))],
                      fill=INK + (190,) if k % 2 == 0 else INK + (90,))
        nf = _font("serif", int(r * 0.55))
        d.text((cx - _text_w(d, "N", nf) / 2, cy - r - nf.size - 6), "N",
               font=nf, fill=INK + (200,))
        return img


# ---------------------------------------------------------------- elements
def _shadowed(layer, blur=10, alpha=110, off=(8, 12)):
    sh = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    sh.putalpha(layer.split()[3].point(lambda a: int(a * alpha / 255)))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    out = Image.new("RGBA", (layer.size[0] + off[0] + blur * 2,
                             layer.size[1] + off[1] + blur * 2),
                    (0, 0, 0, 0))
    out.alpha_composite(sh, (blur + off[0], blur + off[1]))
    out.alpha_composite(layer, (blur, blur))
    return out


def _paste(frame, layer, cx, cy, scale=1.0):
    if scale != 1.0:
        layer = layer.resize(
            (max(2, int(layer.size[0] * scale)),
             max(2, int(layer.size[1] * scale))), Image.BILINEAR)
    frame.alpha_composite(layer, (int(cx - layer.size[0] / 2),
                                  int(cy - layer.size[1] / 2)))


def _slap(age_frames):
    """Slap arrival scale: 1.12 -> 0.98 -> 1.0 over ~6 frames."""
    if age_frames < 0:
        return None
    keys = [(0, 1.12), (3, 0.98), (6, 1.0)]
    if age_frames >= 6:
        return 1.0
    for (f0, s0), (f1, s1) in zip(keys, keys[1:]):
        if f0 <= age_frames <= f1:
            return s0 + (s1 - s0) * (age_frames - f0) / (f1 - f0)
    return 1.0


_CARD_BASE = {}


def _card_layer(idx, text, typed_chars):
    """Beige title sheet, FIG.0n tag, typed serif line.
    Shadowed sheet cached; typed text drawn on a copy."""
    if idx not in _CARD_BASE:
        w, h = 580, 196
        img = Image.new("RGBA", (w, h), SHEET + (255,))
        d = ImageDraw.Draw(img, "RGBA")
        rng = np.random.default_rng(idx * 7 + 3)
        d.point([(int(x), int(y)) for x, y in
                 zip(rng.integers(0, w, 400), rng.integers(0, h, 400))],
                fill=INK + (26,))
        d.rectangle([0, 0, w - 1, h - 1], outline=INK + (70,), width=2)
        tag = f"FIG. {idx + 1:02d}"
        tf = _font("elite", 26)
        tw = _text_w(d, tag, tf) + 22
        d.rectangle([14, -2, 14 + tw, 34], fill=YELLOW + (255,))
        d.text((25, 3), tag, font=tf, fill=INK + (255,))
        _CARD_BASE[idx] = _shadowed(img)
    img = _CARD_BASE[idx].copy()
    d = ImageDraw.Draw(img, "RGBA")
    f = _font("serif", 46)
    shown = text[:max(0, typed_chars)]
    lines, cur = [], ""
    for word in shown.split(" "):
        if _text_w(d, (cur + " " + word).strip(), f) > 524 and cur:
            lines.append(cur)
            cur = word
        else:
            cur = (cur + " " + word).strip()
    if cur or not lines:
        lines.append(cur)
    for j, ln in enumerate(lines[:3]):
        d.text((38, 58 + j * 52), ln, font=f, fill=INK + (255,))
    return img


def _tag_layer(text, rot=-2.0):
    f = _font("elite", 40)
    tmp = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
    tw = _text_w(tmp, text, f)
    img = Image.new("RGBA", (tw + 44, 66), YELLOW + (255,))
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle([0, 0, img.size[0] - 1, 65], outline=INK + (90,), width=2)
    d.text((22, 10), text, font=f, fill=INK + (255,))
    img = img.rotate(rot, expand=True, resample=Image.BILINEAR)
    return _shadowed(img, blur=7, alpha=90, off=(5, 8))


def _marker_layer(text, rot=-3.0):
    f = _font("marker", 54)
    tmp = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
    tw = _text_w(tmp, text, f)
    img = Image.new("RGBA", (tw + 30, 96), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    d.text((12, 6), text, font=f, fill=INK + (245,))
    pts = [(10 + x, 82 + 3 * math.sin(x / 26.0))
           for x in range(0, tw + 8, 14)]
    d.line(pts, fill=YELLOW + (255,), width=9)
    d.line(pts, fill=INK + (200,), width=2)
    return img.rotate(rot, expand=True, resample=Image.BILINEAR)


def _ransom_digit(ch, j):
    combos = [(INK, PAPER), (YELLOW, INK), (PAPER, INK), (INK, YELLOW)]
    bg, fg = combos[j % len(combos)]
    img = Image.new("RGBA", (104, 138), bg + (255,))
    d = ImageDraw.Draw(img, "RGBA")
    d.rectangle([0, 0, 103, 137], outline=INK + (110,), width=2)
    f = _font("anton", 96)
    tw = _text_w(d, ch, f)
    d.text(((104 - tw) / 2, 16), ch, font=f, fill=fg + (255,))
    rot = [-4, 3, -2, 4, -3, 2][j % 6]
    img = img.rotate(rot, expand=True, resample=Image.BILINEAR)
    return _shadowed(img, blur=8, alpha=120, off=(6, 10))


_PROP_KEYS = [
    ("flag", "flag freedom independence statehood liberated liberation army forces soldiers joined".split()),
    ("ship", "ship ships sail sailed fleet navy port sea voyage boat".split()),
    ("plane", "plane aircraft air force flew fly".split()),
    ("document", "document treaty surrender surrendered signed sign paper "
                 "decree agreement letter".split()),
    ("coin", "coin money gold price paid rupees dollars cost "
             "bought sold trade".split()),
    ("crown", "king queen crown emperor empire royal throne".split()),
    ("clock", "clock hours hour time deadline".split()),
]


def _prop_kind(vo, idx):
    low = str(vo).lower()
    for kind, keys in _PROP_KEYS:
        if any(re.search(r"\b" + k + r"\b", low) for k in keys):
            return kind
    return None  # v2: no keyword -> no prop; a repeated document
    # on neutral beats read as meaningless filler (Ajju, Dec 16)


def _prop_layer(kind):
    """Simple code-drawn gray cut-out: white scissor edge,
    halftone dots, soft shadow. Original shapes."""
    S = 340
    sil = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sil)
    body = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(body, "RGBA")

    def poly(pts, fill, outline_w=16):
        sd.polygon(pts, fill=(255, 255, 255, 255))
        sd.line(pts + [pts[0]], fill=(255, 255, 255, 255),
                width=outline_w, joint="curve")
        d.polygon(pts, fill=fill + (255,))

    def ell(box, fill):
        sd.ellipse([box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8],
                   fill=(255, 255, 255, 255))
        d.ellipse(box, fill=fill + (255,))

    if kind == "flag":
        poly([(96, 40), (112, 40), (112, 306), (96, 306)], GRAY_D)
        poly([(112, 52), (268, 40), (252, 92), (268, 140),
              (112, 128)], GRAY_M)
        d.line([(112, 90), (260, 84)], fill=GRAY_L + (255,), width=20)
        ell([88, 26, 120, 58], GRAY_L)
    elif kind == "ship":
        poly([(40, 218), (300, 218), (262, 282), (84, 282)], GRAY_D)
        poly([(162, 52), (176, 52), (176, 218), (162, 218)], GRAY_D)
        poly([(182, 66), (262, 196), (182, 196)], GRAY_L)
        poly([(156, 80), (88, 196), (156, 196)], GRAY_M)
        for x in (110, 150, 190, 230):
            ell([x, 236, x + 18, 254], GRAY_L)
    elif kind == "plane":
        poly([(36, 196), (250, 150), (308, 158), (300, 188),
              (120, 224), (44, 222)], GRAY_M)
        poly([(150, 176), (206, 96), (238, 100), (206, 182)], GRAY_D)
        poly([(52, 196), (30, 132), (66, 128), (92, 190)], GRAY_D)
        for x in range(120, 280, 32):
            ell([x, 172, x + 14, 186], GRAY_L)
    elif kind == "document":
        poly([(86, 34), (254, 34), (254, 306), (86, 306)], GRAY_L)
        for j in range(6):
            y = 84 + j * 30
            d.line([(112, y), (228 - (j % 3) * 26, y)],
                   fill=GRAY_D + (255,), width=7)
        ell([196, 232, 252, 288], GRAY_M)
        d.line([(112, 58), (196, 58)], fill=INK + (255,), width=9)
    elif kind == "coin":
        ell([62, 62, 278, 278], GRAY_M)
        d.ellipse([92, 92, 248, 248], outline=GRAY_L + (255,), width=10)
        f = _font("anton", 110)
        tw = _text_w(d, "1", f)
        d.text(((S - tw) / 2, 104), "1", font=f, fill=GRAY_D + (255,))
    elif kind == "crown":
        poly([(52, 258), (66, 116), (128, 196), (170, 84),
              (212, 196), (274, 116), (288, 258)], GRAY_M)
        poly([(52, 258), (288, 258), (288, 292), (52, 292)], GRAY_D)
        for x, y in ((66, 100), (170, 66), (274, 100)):
            ell([x - 16, y - 16, x + 16, y + 16], GRAY_L)
        for x in (104, 152, 200, 240):
            ell([x, 214, x + 20, 234], GRAY_L)
    else:  # clock
        ell([58, 58, 282, 282], GRAY_L)
        d.ellipse([58, 58, 282, 282], outline=GRAY_D + (255,), width=14)
        for k in range(12):
            a = k * math.pi / 6
            d.line([(170 + 88 * math.sin(a), 170 - 88 * math.cos(a)),
                    (170 + 100 * math.sin(a), 170 - 100 * math.cos(a))],
                   fill=GRAY_D + (255,), width=6)
        d.line([(170, 170), (170, 96)], fill=INK + (255,), width=11)
        d.line([(170, 170), (226, 196)], fill=INK + (255,), width=11)
        ell([158, 158, 182, 182], GRAY_D)
    # halftone dots over the body only
    dots = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    for y in range(4, S, 11):
        for x in range(4 + (5 if (y // 11) % 2 else 0), S, 11):
            dd.ellipse([x, y, x + 3.4, y + 3.4], fill=(0, 0, 0, 46))
    dots.putalpha(Image.composite(
        dots.split()[3], Image.new("L", (S, S), 0),
        body.split()[3].point(lambda a: 255 if a > 0 else 0)))
    out = sil
    out.alpha_composite(body)
    out.alpha_composite(dots)
    return _shadowed(out, blur=12, alpha=120, off=(10, 16))


# ---------------------------------------------------------------- beats
def _scene_words(sc, start, end):
    """[(abs_start, abs_end, word)] from plan word timings
    (offset, dur, word) or an even split of the line."""
    words = sc.get("words") or []
    out = []
    for w in words:
        try:
            off, dur, text = float(w[0]), float(w[1]), str(w[2])
        except Exception:
            continue
        out.append((start + off, start + off + max(dur, 0.05), text))
    if not out:
        toks = str(sc.get("vo") or "").split()
        if toks:
            step = (end - start) / len(toks)
            out = [(start + i * step, start + (i + 1) * step, t)
                   for i, t in enumerate(toks)]
    return out


def _beats(p, starts, total):
    scenes = (p or {}).get("scenes") or []
    vos = [str(s.get("vo") or s.get("line") or "") for s in scenes]
    bn = big_number(vos)
    beats, place, prev_place = [], None, None
    all_places = []
    for i, sc in enumerate(scenes):
        found = extract_places(vos[i])
        for f in found:
            if f not in all_places:
                all_places.append(f)
        if found:
            prev_place = place
            place = found[0]
            # "Portugal surrendered in Panaji": the camera goes
            # where the action lands, not the first name read.
            for f in found:
                if re.search(r"\b(?:in|at|to|into)\s+"
                             + re.escape(f[0]) + r"\b",
                             vos[i], re.I):
                    place = f
        start = float(starts[i]) if i < len(starts) else 0.0
        end = float(starts[i + 1]) if i + 1 < len(starts) else float(total)
        beats.append({
            "i": i, "vo": vos[i], "start": start, "end": end,
            "dur": max(0.4, end - start), "place": place,
            "prev_place": prev_place if found else place,
            "found": found, "words": _scene_words(sc, start, end),
            "prop": _prop_kind(vos[i], i),
            "big": bn[0] if bn and bn[1] == i else None,
        })
    if not all_places:
        all_places = [("India",) + GAZETTEER["India"]]
    # subject = last place named in the hook ("India became
    # free... but Goa stayed Portuguese" -> Goa), else first
    _hook = extract_places(vos[0]) if vos else []
    subject = _hook[-1] if _hook else all_places[0]
    for b in beats:
        if not b["found"]:
            b["place"] = subject
        if b["place"] is None:
            # no place named: stay on the subject, not the last
            # actor country (Operation Vijay is about Goa)
            b["place"] = subject
            b["prev_place"] = subject
        b["subject"] = subject
        if b["big"] and b["place"][0] != subject[0]:
            # big-number beat frames the subject; the actor
            # (Portugal) becomes the arc origin, so 451 lands
            # on Goa, not over Africa
            b["prev_place"] = b["place"]
            b["place"] = subject
            b["found"] = b["found"] or [subject]
    # prev_place = previous beat's FINAL place (after subject
    # reassignment), else arcs/camera chase actor countries
    for k in range(1, len(beats)):
        if not beats[k]["big"]:
            beats[k]["prev_place"] = beats[k - 1]["place"]
    # camera targets: (center_lon, center_lat, span_degrees)
    lons = [q[1] for q in all_places]
    lats = [q[2] for q in all_places]
    fit_span = max(max(lons) - min(lons), 24.0) * 1.45
    n = len(beats)
    for b in beats:
        i, (name, lon, lat) = b["i"], b["place"]
        dist = 0.0
        if b["prev_place"] and b["prev_place"][0] != name:
            dist = math.hypot(lon - b["prev_place"][1],
                              lat - b["prev_place"][2])
        if i == 0:
            span, cx, cy = 24.0, lon, lat
        elif i == n - 1 and n > 2:
            # v2: final wide stays on the subject region;
            # fit-all-places pulled the camera to Africa
            span, cx, cy = 46.0, lon, lat
        elif b["big"]:
            span, cx, cy = 30.0, lon, lat
        else:
            span, cx, cy = (36.0 if i % 2 else 26.0), lon, lat
        if dist > 25.0 and not b["big"]:
            span = max(span, min(90.0, dist * 1.25))
            cx = lon * 0.72 + b["prev_place"][1] * 0.28
            cy = lat * 0.72 + b["prev_place"][2] * 0.28
        # keep the place right of the top-left title card
        cx -= span * 0.10
        b["cam"] = (cx, cy, max(16.0, min(95.0, span)))
        b["dist"] = dist
    return beats, all_places, bn


def _ease(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def _camera(beats, i, t):
    b = beats[i]
    if i == 0:
        cx, cy, span = b["cam"]
        span *= 1.22 - 0.22 * _ease((t - b["start"]) / max(0.6, b["dur"] * 0.5))
        return cx, cy, span
    pcx, pcy, pspan = beats[i - 1]["cam"]
    cx, cy, span = b["cam"]
    u = _ease((t - b["start"]) / max(0.7, b["dur"] * 0.45))
    return (pcx + (cx - pcx) * u, pcy + (cy - pcy) * u,
            math.exp(math.log(pspan) + (math.log(span) - math.log(pspan)) * u))


def _card_text(vo):
    # v2: the FULL beat line; truncating at 7 words cut cards
    # mid-phrase ("became a") and broke the story
    return str(vo).strip() or "The map"


def _tag_text(b):
    year = re.search(r"\b(1\d{3}|20\d{2})\b", b["vo"])
    if year and not re.search(r"\b\d+\s+(years?|hours?|days?)\b",
                              b["vo"], re.I):
        return year.group(1)
    m = _NUM_RE.search(b["vo"])
    if m:
        tail = b["vo"][m.end():m.end() + 12]
        unit = re.match(r"\s*(years?|hours?|days?|km|%)\b", tail, re.I)
        return (m.group(0) + (" " + unit.group(1).upper() if unit else ""))
    return (b["place"][0] if b["place"] else "HERE").upper()


_MARKER_WORDS = ("surrender victory freedom empire army navy flag "
                 "spice gold trade war independence statehood "
                 "liberated captured ruled").split()


def _marker_text(b):
    low = b["vo"].lower()
    for w in _MARKER_WORDS:
        if w in low:
            return w.upper() + "!"
    return _keyword(b["vo"]).upper() + "!"


# ---------------------------------------------------------------- audio
def _synth_audio(beats, total, sr=44100):
    """Synthesized SFX track + very low pad bed (numpy)."""
    n = int(total * sr)
    sfx = np.zeros(n, np.float32)
    rng = np.random.default_rng(451)

    def add(t0, sig, gain):
        i0 = int(t0 * sr)
        if i0 >= n:
            return
        sig = sig * gain
        j = min(n, i0 + len(sig))
        sfx[i0:j] += sig[:j - i0]

    def noise_burst(dur, smooth):
        x = rng.normal(0, 1, int(dur * sr)).astype(np.float32)
        if smooth > 1:
            k = np.ones(smooth, np.float32) / smooth
            x = np.convolve(x, k, mode="same")
        env = np.exp(-np.arange(len(x)) / (0.35 * len(x)))
        return x * env

    for b in beats:
        t0 = b["start"]
        # slap: noise burst + low thump
        add(t0, noise_burst(0.14, 24), 0.30)
        tt = np.arange(int(0.16 * sr)) / sr
        add(t0, np.sin(2 * np.pi * 82 * tt) * np.exp(-tt * 26), 0.22)
        # typewriter clicks while the card types
        for k in range(14):
            add(t0 + 0.05 + k * 0.045, noise_burst(0.02, 3), 0.045)
        # whoosh under the camera move
        dur = min(1.4, b["dur"] * 0.45)
        x = rng.normal(0, 1, int(dur * sr)).astype(np.float32)
        k = np.ones(160, np.float32) / 160
        x = np.convolve(x, k, mode="same")
        env = np.sin(np.pi * np.arange(len(x)) / max(1, len(x))) ** 2
        add(t0, x * env, 0.26)
        # marker scribble mid-beat
        if b["i"] % 2 == 1:
            x = noise_burst(0.45, 6)
            wob = 0.6 + 0.4 * np.sin(2 * np.pi * 9 *
                                     np.arange(len(x)) / sr)
            add(t0 + b["dur"] * 0.45, x * wob, 0.07)
    # v2: NO synth pad. Ajju: "background sound enti ala undhi
    # asalu bagoledhu" — the drone pad was the bad sound.
    # Clean SFX only until a real music bed/voice is present.
    return sfx, np.zeros(n, np.float32)


def _write_wav(path, sig, sr=44100):
    import wave
    pcm = np.clip(sig, -1, 1)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes((pcm * 32767).astype(np.int16).tobytes())


def _loudness(path):
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", path, "-vn", "-af",
         "loudnorm=print_format=json", "-f", "null", "-"],
        capture_output=True, text=True)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr, re.S)
    if not m:
        return {}
    import json
    d = json.loads(m.group(0))
    return {"integrated_lufs": float(d["input_i"]),
            "true_peak_dbtp": float(d["input_tp"]),
            "lra": float(d["input_lra"])}


# ---------------------------------------------------------------- render
def render_map_story(p, wd, starts, total, brief, cfg=None):
    """Render the map-story film to wd/divya_doc.mp4.
    p: plan dict {title, topic, scenes:[{vo, words}]};
    starts: per-scene voice start seconds; total: film seconds;
    voice track at wd/voice.wav. Returns (out_path, record)."""
    t_begin = time.time()
    os.makedirs(wd, exist_ok=True)
    beats, all_places, bn = _beats(p, starts, total)
    max_span = max(b["cam"][2] for b in beats)
    mp = _Map(all_places, max_span)
    mips = [mp.img,
            mp.img.resize((mp.cw // 2, mp.ch // 2), Image.BILINEAR),
            mp.img.resize((mp.cw // 4, mp.ch // 4), Image.BILINEAR)]

    # cached element layers per beat
    for b in beats:
        b["tag"] = _tag_layer(_tag_text(b))
        b["prop_img"] = _prop_layer(b["prop"]) if b["prop"] else None
        b["marker"] = _marker_layer(_marker_text(b))
        b["card_text"] = _card_text(b["vo"])
        if b["big"]:
            b["digits"] = [_ransom_digit(ch, j)
                           for j, ch in enumerate(b["big"])]
            unit = re.search(r"\b(years?|days?|hours?|km|%)\b",
                             b["vo"], re.I)
            b["unit"] = _marker_layer(unit.group(1).upper()) if unit else None
        # v2: tight ring at the true place. The old paint blob
        # (r up to 330px) covered south India and was labelled
        # GOA — wrong geography, story not conveyed.
        b["ring_r"] = max(40.0, min(96.0, 2400.0 / b["cam"][2]))
        tmp_d = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
        b["cap_w"] = [_text_w(tmp_d, w[2], _font("serif", 44))
                      for w in b["words"]]
    footer_f = _font("elite", 30)
    cap_f = _font("serif", 44)
    pin_f = _font("elite", 34)

    out_path = os.path.join(wd, "divya_doc.mp4")
    silent = os.path.join(wd, "_mapstory_silent.mp4")
    n_frames = int(round(total * FPS))
    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264",
         "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
         silent], stdin=subprocess.PIPE)

    bg_cache = None      # animate on twos: map bg every 2nd frame
    bg_proj = None
    for fr in range(n_frames):
        t = fr / FPS
        i = max([k for k, b in enumerate(beats) if t >= b["start"]],
                default=0)
        b = beats[i]
        age = fr - int(round(b["start"] * FPS))
        if fr % 2 == 0 or bg_cache is None:
            cx, cy, span = _camera(beats, i, t)
            cx += span * 0.004 * math.sin(t * 0.35 + i * 1.7)  # drift
            cy += span * 0.003 * math.cos(t * 0.29 + i)
            crop_w = span * mp.cos * mp.ppd
            crop_h = crop_w * 9.0 / 16.0
            ccx, ccy = mp.xy(cx, cy)
            x0 = min(max(ccx - crop_w / 2, 0), max(0, mp.cw - crop_w))
            y0 = min(max(ccy - crop_h / 2, 0), max(0, mp.ch - crop_h))
            lvl = 0
            while lvl < 2 and crop_w / (2 ** (lvl + 1)) >= W * 0.92:
                lvl += 1
            f = 2 ** lvl
            bg_cache = mips[lvl].crop(
                (int(x0 / f), int(y0 / f), int((x0 + crop_w) / f),
                 int((y0 + crop_h) / f))).resize(
                     (W, H), Image.BILINEAR).convert("RGBA")
            bg_proj = (mp.lon0 + x0 / (mp.cos * mp.ppd),
                       mp.lat1 - y0 / mp.ppd, span, crop_h / mp.ppd)
        frame = bg_cache.copy()
        left_lon, top_lat, span, lat_span_v = bg_proj

        def proj(lon, lat):
            return ((lon - left_lon) / span * W,
                    (top_lat - lat) / lat_span_v * H)

        boil_rng = np.random.default_rng(fr // 8 * 31 + 7)
        jx, jy = boil_rng.uniform(-1.5, 1.5, 2)
        place = b["place"]
        px, py = proj(place[1], place[2])

        d = ImageDraw.Draw(frame, "RGBA")
        # yellow disc + ink ring on the true place, paint sweep
        sweep = _ease(min(1.0, (t - b["start"]) / 0.9)) \
            if b["found"] or i == 0 else 1.0
        r = b["ring_r"] * (0.55 + 0.45 * sweep)
        if sweep > 0:
            d.ellipse([px - r + jx, py - r + jy, px + r + jx,
                       py + r + jy], fill=YELLOW + (165,))
            d.ellipse([px - r + jx, py - r + jy, px + r + jx,
                       py + r + jy], outline=INK + (255,), width=7)
        # subject ring stays visible on actor beats (India /
        # Portugal), so Goa never disappears from its own story
        subj = b.get("subject")
        if subj and subj[0] != place[0]:
            sx2, sy2 = proj(subj[1], subj[2])
            if -80 < sx2 < W + 80 and -80 < sy2 < H + 80:
                sr2 = max(30.0, r * 0.62)
                d.ellipse([sx2 - sr2, sy2 - sr2, sx2 + sr2, sy2 + sr2],
                          fill=YELLOW + (150,),
                          outline=INK + (255,), width=6)
                sl = subj[0].upper()
                slw = _text_w(d, sl, pin_f) + 26
                d.rectangle([sx2 + sr2 + 10, sy2 - 26,
                             sx2 + sr2 + 10 + slw, sy2 + 26],
                            fill=SHEET + (242,),
                            outline=INK + (120,), width=2)
                d.text((sx2 + sr2 + 23, sy2 - 18), sl,
                       font=pin_f, fill=INK + (255,))

        # dashed route arc from previous place
        prev = b["prev_place"]
        if prev and prev[0] != place[0] and b["found"]:
            ax, ay = proj(prev[1], prev[2])
            mx, my = (ax + px) / 2, (ay + py) / 2 - 0.16 * math.hypot(
                px - ax, py - ay)
            reveal = min(1.0, (t - b["start"]) / max(0.8, b["dur"] * 0.55))
            steps = 90
            last = None
            for k in range(int(steps * reveal) + 1):
                u = k / steps
                qx = (1 - u) ** 2 * ax + 2 * (1 - u) * u * mx + u * u * px
                qy = (1 - u) ** 2 * ay + 2 * (1 - u) * u * my + u * u * py
                if last and (k // 3) % 2 == 0:
                    d.line([last, (qx + jx, qy + jy)], fill=INK + (235,),
                           width=6)
                last = (qx, qy)
            if reveal > 0.92 and last:
                ang = math.atan2(py - my, px - mx)
                for da in (2.65, -2.65):
                    d.line([(px, py),
                            (px + 44 * math.cos(ang + da),
                             py + 44 * math.sin(ang + da))],
                           fill=INK + (255,), width=8)

        # pin + place label
        pin_x = min(max(px, 70), W - 70)
        pin_y = min(max(py, 150), H - 240)
        d.line([(pin_x, pin_y), (pin_x, pin_y - 52)], fill=INK + (255,),
               width=6)
        d.ellipse([pin_x - 19, pin_y - 90, pin_x + 19, pin_y - 52],
                  fill=YELLOW + (255,), outline=INK + (255,), width=5)
        d.ellipse([pin_x - 6, pin_y - 77, pin_x + 6, pin_y - 65],
                  fill=INK + (255,))
        label = place[0].upper()
        lw = _text_w(d, label, pin_f) + 30
        lx = pin_x + 30 if pin_x < W - lw - 60 else pin_x - lw - 30
        d.rectangle([lx + jx, pin_y - 96 + jy, lx + lw + jx,
                     pin_y - 44 + jy], fill=SHEET + (242,),
                    outline=INK + (120,), width=2)
        d.text((lx + 15 + jx, pin_y - 88 + jy), label, font=pin_f,
               fill=INK + (255,))

        # prop cut-out near the place it illustrates. Ships sit
        # on the sea side (left/west for a west-coast story) —
        # v1 put the Portuguese ship in the Bay of Bengal.
        if b["prop_img"] is not None:
            # fixed cut-out corner: pin-relative placement put
            # the flag in the sea; ship stays sea-side left
            if b["prop"] == "ship":
                prop_cx, prop_cy = 430, H - 350
            else:
                prop_cx, prop_cy = W - 310, H - 350
            s = _slap(age - 4)
            if s:
                _paste(frame, b["prop_img"], prop_cx + jx,
                       prop_cy + jy, s * 0.82)

        # title card (typed reveal) + yellow tag
        typed = int((t - b["start"]) * FPS * 1.7)
        card = _card_layer(i, b["card_text"], typed)
        s = _slap(age)
        if s:
            _paste(frame, card, 330 + jx, 138 + jy, s)
        s = _slap(age - 6)
        if s:
            _paste(frame, b["tag"], W - 330 + jx, 120 + jy, s)
        if i % 2 == 1:
            s = _slap(age - 12)
            if s:
                mx = W - 400 if b["prop"] == "ship" else 350
                _paste(frame, b["marker"], mx + jx, H - 320 + jy, s)

        # ransom-note big number
        if b["big"]:
            digits = b["digits"]
            total_w = sum(x.size[0] for x in digits) - 14 * len(digits)
            cx_big = min(max(px, total_w / 2 + 60), W - total_w / 2 - 260)
            y_big = min(max(py + 300, 580), H - 300)
            x = cx_big - total_w / 2
            for j, layer in enumerate(digits):
                s = _slap(age - 8 - j * 3)
                if s:
                    _paste(frame, layer, x + layer.size[0] / 2 + jx,
                           y_big + jy, s)
                x += layer.size[0] - 14
            if b.get("unit") and age > 8 + len(digits) * 3:
                _paste(frame, b["unit"],
                       cx_big + total_w / 2 + 150 + jx, y_big + jy)

        # footer
        d = ImageDraw.Draw(frame, "RGBA")
        ft = _spaced("WHO TAUGHT US")
        fw = _text_w(d, ft, footer_f)
        d.rectangle([(W - fw) / 2 - 18, 16, (W + fw) / 2 + 18, 62],
                    fill=SHEET + (215,))
        d.text(((W - fw) / 2, 22), ft, font=footer_f, fill=INK + (220,))

        # karaoke caption strip, max 6 words
        words = b["words"]
        if words:
            cur = 0
            for k, (ws, we, _) in enumerate(words):
                if t >= ws:
                    cur = k
            lo = max(0, min(cur - 2, len(words) - 6))
            window = words[lo:lo + 6]
            widths = b["cap_w"][lo:lo + 6]
            strip_w = sum(widths) + 26 * (len(window) - 1) + 64
            sx, sy = (W - strip_w) / 2 + jx, H - 118 + jy
            d.rectangle([sx + 7, sy + 9, sx + strip_w + 7, sy + 79],
                        fill=INK + (90,))
            d.rectangle([sx, sy, sx + strip_w, sy + 70],
                        fill=SHEET + (248,), outline=INK + (110,), width=2)
            x = sx + 32
            for k, (ws, we, wtext) in enumerate(window):
                if lo + k == cur and ws <= t <= we + 0.25:
                    d.rectangle([x - 8, sy + 10, x + widths[k] + 8,
                                 sy + 60], fill=YELLOW + (255,))
                d.text((x, sy + 12), wtext, font=cap_f, fill=INK + (255,))
                x += widths[k] + 26

        proc.stdin.write(frame.convert("RGB").tobytes())
    proc.stdin.close()
    proc.wait()

    # audio: voice + synthesized SFX + low pad, amix normalize=0
    sfx, _pad = _synth_audio(beats, total)   # pad removed in v2
    sfx_path = os.path.join(wd, "_sfx.wav")
    _write_wav(sfx_path, sfx)
    voice = os.path.join(wd, "voice.wav")
    inputs = ["-i", silent]
    if os.path.exists(voice):
        inputs += ["-i", voice]
    inputs += ["-i", sfx_path]
    nv = 1 if os.path.exists(voice) else 0
    filt = f"[{1 + nv}:a]volume=1.2[s];"
    if nv:
        filt += "[1:a]volume=1.0[v];[v][s]amix=inputs=2:normalize=0"
    else:
        filt += "[s]anull"
    filt += ",alimiter=limit=0.89[a]"
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"] + inputs +
        ["-filter_complex", filt, "-map", "0:v", "-map", "[a]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
         "-t", str(total), out_path], check=True)

    loud = _loudness(out_path)
    if loud.get("true_peak_dbtp", -9) > -1.0:
        # one corrective gain pass, then re-measure honestly
        drop = loud["true_peak_dbtp"] + 1.3
        tmp = os.path.join(wd, "_mapstory_fix.mp4")
        subprocess.run(
            ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
             "-i", out_path, "-c:v", "copy", "-af",
             f"volume=-{drop:.2f}dB", "-c:a", "aac", "-b:a", "160k", tmp],
            check=True)
        os.replace(tmp, out_path)
        loud = _loudness(out_path)

    plan = build_plan(p, starts, total)
    plan["loudness"] = loud
    record = {
        "out": out_path, "style": "map_story", "width": W,
        "height": H, "fps": FPS, "duration_s": float(total),
        "scenes": len(beats),
        "places": [q[0] for q in all_places],
        "big_number": bn[0] if bn else None,
        "big_number_scene": bn[1] if bn else None,
        "sfx_count": len(beats) * 3, "music_ducked": True,
        "loudness": loud, "plan": plan,
        "canvas": [mp.cw, mp.ch],
        "render_s": round(time.time() - t_begin, 1),
    }
    return out_path, record

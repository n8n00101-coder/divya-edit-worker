"""Real-model cartoon short engine (Ajju Dec 25-26).

REAL_MODEL_CARTOON_PROCEDURE consumer: coded boxes DON'T — real CC0
GLB models (Mint) software-rendered (numpy/PIL, runner has no
browser/three), realistic ocean colours, sheet first then video.
Models download cheyyali runner lo; license CC0, credits note lo.
"""
import io, json, math, os, struct, subprocess
import numpy as np
from PIL import Image, ImageDraw

MODELS = {
    "ship": "https://mint.gg/free-3d-models/wooden-sailing-galleon",
    "captain": "https://mint.gg/free-3d-models/pirate-captain-character",
    "sailor": "https://mint.gg/free-3d-models/navy-sailor-character",
}
LOCAL = {
    "ship": "wooden-sailing-galleon.glb",
    "captain": "pirate-captain-character.glb",
    "sailor": "navy-sailor-character.glb",
}


def load_glb(path):
    data = open(path, "rb").read()
    assert data[:4] == b"glTF", "not GLB"
    ln = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + ln])
    off = 20 + ln
    bln = struct.unpack("<I", data[off:off + 4])[0]
    binbuf = data[off + 8:off + 8 + bln]
    verts, faces, cols = [], [], []
    mats = gltf.get("materials", [])
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            def acc(idx):
                a = gltf["accessors"][idx]
                bv = gltf["bufferViews"][a["bufferView"]]
                start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
                ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
                dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32,
                      5121: np.uint8}[a["componentType"]]
                arr = np.frombuffer(binbuf, dtype=dt, count=a["count"] * ncomp,
                                    offset=start).reshape(-1, ncomp)
                return arr
            pos = acc(prim["attributes"]["POSITION"]).astype(np.float64)
            idx = acc(prim["indices"]).reshape(-1).astype(np.int64)
            base = sum(len(v) for v in verts)
            verts.append(pos)
            faces.append(idx.reshape(-1, 3) + base)
            col = (0.72, 0.62, 0.5)
            mi = prim.get("material")
            uv = None
            if "TEXCOORD_0" in prim["attributes"]:
                uv = acc(prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
            if mi is not None and mi < len(mats):
                f = (mats[mi].get("pbrMetallicRoughness", {})
                     .get("baseColorFactor"))
                if f:
                    col = tuple(f[:3])
            tex = None
            if mi is not None and mi < len(mats):
                ti = (mats[mi].get("pbrMetallicRoughness", {})
                      .get("baseColorTexture", {}).get("index"))
                if ti is not None:
                    src = gltf["textures"][ti]["source"]
                    im = gltf["images"][src]
                    bv = gltf["bufferViews"][im["bufferView"]]
                    raw = binbuf[bv.get("byteOffset",0):bv.get("byteOffset",0)+bv["byteLength"]]
                    tex = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"),
                                     dtype=np.float64) / 255.0
            if tex is not None and uv is not None:
                fidx = idx.reshape(-1, 3)
                cuv = uv[fidx].mean(1)
                tx = np.clip((cuv[:,0] % 1.0) * (tex.shape[1]-1), 0, tex.shape[1]-1).astype(int)
                ty = np.clip((cuv[:,1] % 1.0) * (tex.shape[0]-1), 0, tex.shape[0]-1).astype(int)
                cols.extend([tuple(c) for c in tex[ty, tx] * np.array(col)])
            else:
                cols.extend([col] * (len(idx) // 3))
    V = np.vstack(verts)
    F = np.vstack(faces)
    # node transforms: single-mesh Mint models, apply root scale/rot if any
    return V, F, np.array(cols)


def render_frame(models, t, W=960, H=540):
    """models: list of (V,F,cols,scale,offset,roty). Storm ocean scene."""
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img, "RGBA")
    # sky gradient storm
    for y in range(H):
        k = y / H
        if k < 0.55:
            c = tuple(int(a + (b - a) * (k / 0.55))
                      for a, b in zip((38, 52, 72), (112, 128, 142)))
        else:
            c = tuple(int(a + (b - a) * ((k - 0.55) / 0.45))
                      for a, b in zip((10, 62, 78), (4, 34, 52)))
        d.line([(0, y), (W, y)], fill=c)
    horizon = int(H * 0.55)
    # ocean waves + foam
    rng = np.random.default_rng(7)
    for i in range(34):
        y = horizon + int((i / 34) ** 1.6 * (H - horizon))
        amp = 2 + (y - horizon) / 14
        pts = [(x, y + math.sin(x / 46 + t * 2 + i) * amp)
               for x in range(0, W, 24)]
        alpha = 60 + int(120 * (y - horizon) / max(1, H - horizon))
        d.line(pts, fill=(190, 220, 228, alpha), width=2)
    # rain
    for i in range(160):
        x = (rng.integers(0, W) + int(t * 260)) % W
        y = (rng.integers(0, H) + int(t * 620)) % H
        d.line([(x, y), (x - 4, y + 13)], fill=(200, 215, 230, 90), width=1)
    # models painter-sorted
    rock = math.sin(t * 0.9) * 0.045
    bob = math.sin(t * 1.3) * 7
    tris = []
    for V, F, cols, scale, offset, roty in models:
        v = V.copy()
        v -= (v.max(0) + v.min(0)) / 2
        v *= scale / max(1e-6, (v.max(0) - v.min(0)).max())
        cy, sy = math.cos(roty), math.sin(roty)
        v = np.column_stack([v[:, 0] * cy + v[:, 2] * sy, v[:, 1],
                             -v[:, 0] * sy + v[:, 2] * cy])
        cz, sz = math.cos(rock), math.sin(rock)
        v = np.column_stack([v[:, 0] * cz - v[:, 1] * sz,
                             v[:, 0] * sz + v[:, 1] * cz, v[:, 2]])
        v[:, 0] += offset[0]; v[:, 1] += offset[1] + bob
        depth = v[F].mean(1)[:, 2]
        light = np.array([-0.4, 0.8, 0.45]); light /= np.linalg.norm(light)
        tri = v[F]
        n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        nl = np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
        shade = 0.45 + 0.55 * np.abs((n / nl) @ light)
        for i in range(len(F)):
            tris.append((depth[i], tri[i], cols[i] * shade[i]))
    tris.sort(key=lambda x: x[0])
    for _, tri, col in tris:
        pts = [(float(p[0]), float(H - p[1])) for p in tri]
        c = tuple(int(max(0, min(255, x * 255))) for x in col)
        d.polygon(pts, fill=c)
    return img


def ensure_models(wd):
    """Local cache first (divya proof models), else Mint download."""
    import urllib.request
    paths = {}
    cache_dirs = [os.path.join(wd, "models"),
                  os.path.expanduser("~/workspace/cartoon-short/models"),
                  os.path.join(os.path.dirname(__file__), "assets")]
    for name, fn in LOCAL.items():
        found = None
        for cd in cache_dirs:
            p = os.path.join(cd, fn)
            if os.path.exists(p):
                found = p; break
        if not found:
            raise RuntimeError(
                f"real model {name} runner lo ledhu, Mint download "
                f"route inka wire cheyyaledhu ({MODELS[name]}) — "
                "coded boxes tho fake cheyyanu")
        paths[name] = found
    return paths


def render_sheet_and_video(wd, seconds=12, fps=12):
    paths = ensure_models(wd)
    ship = load_glb(paths["ship"])
    cap = load_glb(paths["captain"])
    sail = load_glb(paths["sailor"])
    W, H = 960, 540
    models = [
        (*ship, 620, (W * 0.5, H * 0.52), -0.5),
        (*cap, 120, (W * 0.42, H * 0.62), -0.4),
        (*sail, 110, (W * 0.60, H * 0.60), -0.6),
    ]
    frames = []
    sheet_frames = []
    total = seconds * fps
    fdir = os.path.join(wd, "frames"); os.makedirs(fdir, exist_ok=True)
    for i in range(total):
        t = i / fps
        img = render_frame(models, t, W, H)
        p = os.path.join(fdir, f"f{i:04d}.jpg")
        img.save(p, quality=88)
        frames.append(p)
        if i in (0, total // 3, 2 * total // 3, total - 1):
            sheet_frames.append(img.copy())
    sheet = Image.new("RGB", (W, H))
    for j, fr in enumerate(sheet_frames[:4]):
        sheet.paste(fr.resize((W // 2, H // 2)),
                    ((j % 2) * W // 2, (j // 2) * H // 2))
    sheet_path = os.path.join(wd, "sheet.jpg")
    sheet.save(sheet_path, quality=90)
    out = os.path.join(wd, "real-model-cartoon.mp4")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", str(fps),
                    "-i", os.path.join(fdir, "f%04d.jpg"),
                    "-vf", "scale=1920:1080:flags=lanczos",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", out],
                   check=True)
    return sheet_path, out

"""
BURJ KHALIFA correct-design module (divya-made Blender own code, 2026-12-29 night).
Ajju verdict on v3: "Burj asalu burj design lo ledhu".
Why v3 failed: 27 alternating light/dark stacked BOX wings (17 m wide, flat ends)
around a hex core + thin detached needle = striped cone / wedding cake, NOT Burj.
Real design (sources in AUDIT-BURJ.md):
- Triple-lobed Y plan: 3 wings at 120 deg around hexagonal central core (SOM/official).
- 27 setbacks in upward SPIRAL: wings step back one after another (9 per wing here),
  each step = terrace shoulder; core emerges at top into sculpted steel spire.
- 828 m architectural (CTBUH); highest occupied 584.5 m; spire ~242 m (585->828).
- Facade: reflective blue-grey glass + aluminium/textured stainless spandrels +
  VERTICAL tubular fins (panel ~1.4 m wide x 3.3 m high); mechanical bands ~30 floors.
- Podium ~150 m wide low annex anchoring base, glazed entry pavilions.
Model: each wing = lofted rounded-nose scalloped-bay outline (not a box), tiered
with spiral-offset setback heights; core = lofted tri-lobed taper; spire = stepped
shrinking tiers + needle. Facade shader uses UV in METRES (u=perimeter, v=height)
for vertical fins + floor lines + mechanical bands. 1 unit = 1 m, height exact 828.
"""
import bpy, math
from mathutils import Vector

WING_ANGLES = [math.radians(-90), math.radians(30), math.radians(150)]  # one wing to camera(-Y)

def _mat(name, color, metal=0.0, rough=0.5):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m

def facade_mat():
    """Blue-grey glass + vertical stainless fins + floor spandrels + mech bands.
    UV is in metres: u around perimeter, v = height. Panel 1.4 x 3.3 m (source)."""
    name = "burj_facade"
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = 0.55
    bsdf.inputs["Roughness"].default_value = 0.28
    uv = nt.nodes.new("ShaderNodeUVMap")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs["Vector"])
    def mathnode(op, a=None, bval=None):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op
        if a is not None: nt.links.new(a, n.inputs[0])
        if bval is not None: n.inputs[1].default_value = bval
        return n
    def mixcol(fac, c1, c2):
        n = nt.nodes.new("ShaderNodeMixRGB"); n.blend_type = 'MIX'
        nt.links.new(fac, n.inputs["Fac"])
        if isinstance(c1, tuple): n.inputs["Color1"].default_value = (*c1, 1)
        else: nt.links.new(c1, n.inputs["Color1"])
        if isinstance(c2, tuple): n.inputs["Color2"].default_value = (*c2, 1)
        else: nt.links.new(c2, n.inputs["Color2"])
        return n.outputs["Color"]
    # vertical fins: u mod 1.4 < 0.17  -> bright stainless
    fin = mathnode('LESS_THAN', mathnode('MODULO', sep.outputs["X"], 1.4).outputs[0], 0.17)
    # floor spandrel: v mod 3.3 < 0.30 -> light aluminium
    flr = mathnode('LESS_THAN', mathnode('MODULO', sep.outputs["Y"], 3.3).outputs[0], 0.30)
    # mechanical band every ~99 m (30 floors), 5.5 m tall, darker louvre
    mech = mathnode('LESS_THAN', mathnode('MODULO', mathnode('ADD', sep.outputs["Y"], 42.0).outputs[0], 99.0).outputs[0], 4.0)
    col = mixcol(flr.outputs[0], (0.13, 0.26, 0.40), (0.38, 0.48, 0.58))       # glass -> spandrel
    col = mixcol(fin.outputs[0], col, (0.62, 0.68, 0.74))                        # -> stainless fin
    col = mixcol(mech.outputs[0], col, (0.24, 0.32, 0.42))                       # -> mech band
    nt.links.new(col, bsdf.inputs["Base Color"])
    return m

def loft(name, outline_bot, outline_top, z0, z1, mats, parent):
    """Loft outline (list of (x,y)) z0->z1. UV u=perimeter metres, v=height metres.
    mats = [side_mat, cap_mat]. Top cap = terrace."""
    n = len(outline_bot)
    assert len(outline_top) == n
    verts = [(x, y, z0) for x, y in outline_bot] + [(x, y, z1) for x, y in outline_top]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, j + n, i + n))
    faces.append(tuple(range(2 * n - 1, n - 1, -1)))  # top cap
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    # UVs in metres
    per = [0.0]
    for i in range(1, n + 1):
        a = outline_bot[i - 1]; b = outline_bot[i % n]
        per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            idx = vi % n
            uv.data[li].uv = (per[idx], z1 if vi >= n else z0)
    for m in mats: me.materials.append(m)
    for poly in me.polygons:
        poly.material_index = 1 if len(poly.vertices) > 4 else 0
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.shade_smooth()
    mod = o.modifiers.new("split", 'EDGE_SPLIT'); mod.split_angle = math.radians(38)
    o.select_set(False)
    if parent: o.parent = parent
    return o

def wing_outline(length, width, ang, samples=26):
    """Rounded-nose wing plan, scalloped bays, local +X outward then rotated.
    Root buried in core (x=-8), nose tip at x=length."""
    pts = []
    def halfw(t):
        # root narrower, full mid, rounded nose to a blunt fin tip
        base = 0.80 + 0.20 * min(1.0, t / 0.35)
        if t > 0.74:
            s = (t - 0.74) / 0.26
            base *= math.sqrt(max(0.012, 1 - 0.94 * s * s))
        scallop = 1.0 + 0.09 * math.sin(t * math.pi * 5.0) * (1 - t * 0.6)  # bay bulges
        return width / 2 * base * scallop
    side = []
    for i in range(samples + 1):
        t = i / samples
        x = -8 + t * (length + 8)
        side.append((x, halfw(t)))
    local = side + [(x, -y) for x, y in reversed(side)]
    ca, sa = math.cos(ang), math.sin(ang)
    return [(x * ca - y * sa, x * sa + y * ca) for x, y in local]

def core_outline(radius, samples=72):
    """Tri-lobed core outline, lobes aligned to wings."""
    pts = []
    for i in range(samples):
        th = 2 * math.pi * i / samples
        r = radius * (1.0 + 0.13 * math.cos(3 * (th - WING_ANGLES[0])))
        pts.append((r * math.cos(th), r * math.sin(th)))
    return pts

def build_burj_correct(parent):
    glass = facade_mat()
    terrace = _mat("burj_terrace", (0.20, 0.24, 0.30), 0.7, 0.45)
    steel = _mat("burj_steel", (0.55, 0.62, 0.70), 0.95, 0.22)
    podium_glass = _mat("burj_podium", (0.24, 0.36, 0.48), 0.85, 0.16)
    roof_m = _mat("burj_roof", (0.42, 0.44, 0.46), 0.4, 0.6)

    # --- 3 wings, 9 setback tiers each = 27 spiral setbacks, offsets 0/20/40 m ---
    lengths = [58, 54, 50, 46, 42, 38, 34, 30, 26]      # nose radius from centre
    widths  = [31, 30, 29, 27.5, 26, 24, 22.5, 21, 19]
    tier_h = 60.0
    for w, ang in enumerate(WING_ANGLES):
        offset = w * 20.0  # spiral: wing0 steps first, then wing1, then wing2
        for i in range(9):
            z0 = 0.0 if i == 0 else offset + i * tier_h
            z1 = offset + (i + 1) * tier_h
            # slight taper within tier (top outline 1.2% smaller) - not a cone
            ob = wing_outline(lengths[i], widths[i], ang)
            ot = wing_outline(lengths[i] * 0.995, widths[i] * 0.99, ang)
            loft(f"wing{w}_tier{i}", ob, ot, z0, z1, [glass, terrace], parent)
            # parapet lip on terrace edge
            pb = wing_outline(lengths[i] * 1.008, widths[i] * 1.02, ang)
            loft(f"wing{w}_parapet{i}", pb, pb, z1, z1 + 1.1, [steel, steel], parent)

    # --- central core: tri-lobed taper, stepped rings, ground -> 600 ---
    core_steps = [(0, 20.5), (120, 18.5), (240, 16.5), (360, 14.5), (470, 12.5), (545, 11.5), (600, 11.0)]
    for (z0, r0), (z1, r1) in zip(core_steps, core_steps[1:]):
        loft(f"core_{int(z0)}", core_outline(r0), core_outline(r1), z0, z1, [glass, terrace], parent)

    # --- spire: core emerges, stepped shrinking tiers 600->785, needle ->828 exact ---
    spire_steps = [(600, 11.0), (655, 9.5), (705, 7.8), (745, 6.0), (775, 4.4), (800, 2.8)]
    for (z0, r0), (z1, r1) in zip(spire_steps, spire_steps[1:]):
        loft(f"spire_{int(z0)}", core_outline(r0, 48), core_outline(r1, 48), z0, z1, [glass, terrace], parent)
        # collar ring at each spire tier top
        loft(f"collar_{int(z1)}", core_outline(r1 * 1.18, 48), core_outline(r1 * 1.18, 48),
             z1 - 1.4, z1, [steel, steel], parent)
    # needle pinnacle 795 -> 828
    loft("needle", core_outline(2.8, 32), core_outline(0.14, 32), 800, 828, [steel, steel], parent)
    # aviation beacon
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.85, location=(0, 0, 762))
    bc = bpy.context.object; bc.name = "beacon"
    bc.data.materials.append(_mat("beacon_red", (0.8, 0.08, 0.05), 0.2, 0.3)); bc.parent = parent

    # --- podium: low curved annex lobes at each wing + entry pavilions (~150 m wide) ---
    for w, ang in enumerate(WING_ANGLES):
        ob = wing_outline(74, 44, ang); ot = wing_outline(71, 42, ang)
        loft(f"podium{w}", ob, ot, 0, 17, [glass, roof_m], parent)
        ob2 = wing_outline(66, 38, ang); ot2 = wing_outline(64, 37, ang)
        loft(f"podium2_{w}", ob2, ot2, 17, 23, [glass, roof_m], parent)
        # glazed entry pavilion at wing foot
        ca, sa = math.cos(ang), math.sin(ang)
        bpy.ops.mesh.primitive_cube_add(location=(66 * ca, 66 * sa, 6), rotation=(0, 0, ang))
        pav = bpy.context.object; pav.name = f"pavilion{w}"; pav.dimensions = (20, 26, 12)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        pav.data.materials.append(podium_glass)
        bev = pav.modifiers.new("bev", 'BEVEL'); bev.width = 3.0; bev.segments = 3
        pav.parent = parent
        # canopy slab over entry
        bpy.ops.mesh.primitive_cube_add(location=(74 * ca, 74 * sa, 12.4), rotation=(0, 0, ang))
        can = bpy.context.object; can.name = f"canopy{w}"; can.dimensions = (10, 24, 1.8)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        can.data.materials.append(steel); can.parent = parent
    return parent

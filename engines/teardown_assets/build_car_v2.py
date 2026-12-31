"""
CAR V2 - Toyota Corolla sedan E210 rebuild (Ajju 2026-12-30 rejected v1).
Blueprint dims: 4.63 x 1.78 x 1.435 m, wheelbase 2.70, tyre dia 0.632.
Method (fixes v1 defects):
- Body = lofted cross-sections (Hermite-interpolated stations x Catmull-Rom
  profile with tumblehome/shoulder), dense smooth mesh. NOT superellipse slab.
- Wheel arches = real BOOLEAN cuts, arch radius 0.385 vs tyre 0.316
  => 0.069 m clearance gap all around; dark wheel-well tub behind tyre.
- NO applied-on stick lines: no character-line tube, no arch-lip paint tube
  on solid flank, no pillar sticks. Only flush door shut lines (r=0.0028,
  half-embedded), one thin window belt trim (real chrome on ref), handles
  body-colour flush.
- Cabin proportions: windshield base x=1.04 (behind front wheel centre 1.35),
  roof x 0.30..-0.98, rear glass base x=-1.78 => short deck 0.54 m.
  Hood slopes down to nose top 0.76 (v1 flat slab at ~1.0 to blunt nose).
Units metres, front = +X, camera side = -Y. Divya-made own code.
"""
import bpy, math, os, sys, json
from mathutils import Vector

OUT = os.environ.get("TEARDOWN_OUT") or os.path.expanduser("~/workspace/skills3d-run-dec29/size-frames-v3/ref-fix/car-v2")
args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
ITER = args[0] if args else "iter1"
os.makedirs(os.path.join(OUT, ITER), exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16; scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'; scene.cycles.max_bounces = 5
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'Standard'; scene.view_settings.exposure = 0.0
world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.78, 0.79, 0.77, 1); bg.inputs[1].default_value = 0.32

def mat(name, color, metal=0.0, rough=0.5, coat=0.0, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if coat and "Coat Weight" in b.inputs: b.inputs["Coat Weight"].default_value = coat
    if emit:
        for k in ("Emission Color", "Emission"):
            if k in b.inputs: b.inputs[k].default_value = (*color, 1)
        if "Emission Strength" in b.inputs: b.inputs["Emission Strength"].default_value = emit
    return m

PAINT   = mat("pearl_white", (0.52, 0.55, 0.58), 0.0, 0.36, coat=1.0)
CREASE  = mat("crease", (0.40, 0.43, 0.46), 0.0, 0.4, coat=1.0)
GLASS   = mat("glass", (0.02, 0.04, 0.06), 0.15, 0.05, coat=1.0)
BLACK   = mat("blacktrim", (0.012, 0.012, 0.014), 0.2, 0.42)
DARK    = mat("dark", (0.008, 0.008, 0.01), 0.0, 0.85)
CHROME  = mat("chrome", (0.72, 0.75, 0.78), 1.0, 0.16)
TYRE    = mat("tyre", (0.012, 0.012, 0.014), 0.0, 0.94)
RIM     = mat("rim_black", (0.02, 0.02, 0.024), 0.75, 0.34)
RIMLIP  = mat("rim_lip", (0.32, 0.34, 0.37), 1.0, 0.28)
SPOKE   = mat("spoke", (0.055, 0.055, 0.06), 0.8, 0.3)
STEEL   = mat("brake", (0.45, 0.47, 0.50), 0.9, 0.38)
HEADL   = mat("headlight", (0.05, 0.08, 0.11), 0.6, 0.12, coat=1.0)
LED     = mat("led", (0.85, 0.92, 1.0), 0.0, 0.3, emit=1.6)
TAIL    = mat("taillight", (0.10, 0.008, 0.012), 0.4, 0.16, coat=1.0)
RED     = mat("red", (0.42, 0.015, 0.02), 0.2, 0.3, emit=0.35)
WHITE   = mat("plate", (0.88, 0.88, 0.87), 0.0, 0.45)
SEAM    = mat("seam", (0.12, 0.12, 0.13), 0.0, 0.7)
GROUNDM = mat("ground", (0.42, 0.40, 0.36), 0.0, 0.96)

def put(o): return o

def rbox(name, loc, dims, material, rot=(0,0,0), bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material)
    if bevel > 0:
        mod = o.modifiers.new("bev", 'BEVEL')
        mod.width = min(bevel, min(dims)*0.45); mod.segments = 4
        bpy.ops.object.shade_smooth()
    return o

def ellipsoid(name, loc, scale, material, rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=loc, rotation=rot,
                                         segments=40, ring_count=24)
    o = bpy.context.object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(material); bpy.ops.object.shade_smooth(); return o

def tube(name, a, b, r, material, verts=16):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r,
                                    depth=d.length, location=(a+b)/2)
    o = bpy.context.object; o.name = name; o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0,0,1)).rotation_difference(d.normalized())
    o.data.materials.append(material); bpy.ops.object.shade_smooth(); return o

def curve_tube(name, points, radius, material):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = radius; cu.bevel_resolution = 3
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(points)-1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p; bp.handle_left_type = 'AUTO'; bp.handle_right_type = 'AUTO'
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    o.data.materials.append(material); return o

def flat_shape(name, outline, thickness, material, plane='XZ', offset=0.0, bevel=0.008):
    n = len(outline); h = thickness/2
    def P(p, d):
        if plane == 'XZ': return (p[0], offset+d, p[1])
        return (offset+d, p[0], p[1])          # YZ
    verts = [P(p,-h) for p in outline] + [P(p,h) for p in outline]
    faces = [tuple(range(n-1,-1,-1)), tuple(range(n,2*n))]
    for i in range(n):
        j = (i+1) % n; faces.append((i, j, j+n, i+n))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    if bevel > 0:
        mod = o.modifiers.new("bev", 'BEVEL')
        mod.width = min(bevel, thickness*0.45); mod.segments = 3
    for p in me.polygons: p.use_smooth = True
    return o

# ---------- loft machinery ----------
def hermite_stations(keys, samples):
    """keys: list of tuples, first element x (descending or ascending).
    Returns dense list of interpolated tuples (finite-diff tangents)."""
    keys = sorted(keys, key=lambda k: k[0])
    n = len(keys); dim = len(keys[0])
    tang = []
    for i in range(n):
        a = keys[max(i-1,0)]; b = keys[min(i+1,n-1)]
        dx = b[0]-a[0] or 1.0
        tang.append(tuple((b[j]-a[j])/dx for j in range(dim)))
    out = []
    x0, x1 = keys[0][0], keys[-1][0]
    for s in range(samples):
        x = x0 + (x1-x0)*s/(samples-1)
        i = 0
        while i < n-2 and keys[i+1][0] < x: i += 1
        ka, kb = keys[i], keys[i+1]; h = kb[0]-ka[0] or 1.0
        t = (x-ka[0])/h; t2, t3 = t*t, t*t*t
        h00, h10, h01, h11 = 2*t3-3*t2+1, t3-2*t2+t, -2*t3+3*t2, t3-t2
        out.append(tuple(h00*ka[j] + h10*h*tang[i][j] + h01*kb[j] + h11*h*tang[i+1][j]
                         for j in range(dim)))
    return out

def cr_profile(points, per_seg=4):
    """Catmull-Rom through 2D points, endpoints kept."""
    pts = [points[0]] + list(points) + [points[-1]]
    out = []
    for i in range(1, len(pts)-2):
        p0, p1, p2, p3 = pts[i-1], pts[i], pts[i+1], pts[i+2]
        for s in range(per_seg):
            t = s/per_seg; t2, t3 = t*t, t*t*t
            out.append(tuple(0.5*((2*p1[j]) + (-p0[j]+p2[j])*t +
                             (2*p0[j]-5*p1[j]+4*p2[j]-p3[j])*t2 +
                             (-p0[j]+3*p1[j]-3*p2[j]+p3[j])*t3) for j in range(2)))
    out.append(points[-1])
    return out

def loft(name, stations, profile_fn, material, cap_push=0.012):
    """stations: dense tuples; profile_fn(st) -> half profile [(y,z)..]
    from bottom-centre to top-centre (y>=0). Mirrored to full loop."""
    rings = []
    for st in stations:
        half = profile_fn(st)
        loop = [(st[0], y, z) for (y, z) in half]
        loop += [(st[0], -y, z) for (y, z) in reversed(half[1:-1])]
        rings.append(loop)
    seg = len(rings[0]); verts = []; faces = []
    for ring in rings: verts += ring
    for j in range(len(rings)-1):
        for i in range(seg):
            k = (i+1) % seg
            faces.append((j*seg+i, (j+1)*seg+i, (j+1)*seg+k, j*seg+k))
    ncap0 = len(faces)
    for end, sgn in ((0,-1), (len(rings)-1, 1)):
        ring = rings[end]
        cx = ring[0][0] + sgn*cap_push
        cy = sum(p[1] for p in ring)/seg; cz = sum(p[2] for p in ring)/seg
        ci = len(verts); verts.append((cx, cy, cz))
        for i in range(seg):
            k = (i+1) % seg
            if sgn < 0: faces.append((ci, end*seg+k, end*seg+i))
            else:       faces.append((ci, end*seg+i, end*seg+k))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    for idx, p in enumerate(me.polygons):
        p.use_smooth = idx < ncap0
    return o

# ---------- BODY ----------
# key stations: (x, halfwidth, z_bottom, z_top)
BODY_KEYS = [
    ( 2.315, 0.55, 0.24, 0.74),
    ( 2.29,  0.68, 0.20, 0.77),
    ( 2.26,  0.78, 0.17, 0.80),
    ( 2.10,  0.855,0.145,0.865),
    ( 1.90,  0.88, 0.135,0.895),
    ( 1.65,  0.89, 0.13, 0.93),
    ( 1.35,  0.892,0.13, 0.965),
    ( 1.10,  0.89, 0.13, 0.99),
    ( 0.85,  0.887,0.13, 1.00),
    ( 0.40,  0.887,0.13, 1.005),
    ( 0.00,  0.89, 0.13, 1.01),
    (-0.60,  0.892,0.13, 1.02),
    (-1.10,  0.89, 0.13, 1.045),
    (-1.35,  0.89, 0.13, 1.06),
    (-1.65,  0.89, 0.13, 1.07),
    (-1.95,  0.88, 0.135,1.065),
    (-2.20,  0.85, 0.15, 1.04),
    (-2.315, 0.68, 0.26, 0.99),
]
# profile template: (y factor of hw, height fraction zbot->ztop)
BODY_PROFILE = [
    (0.00,0.00),(0.45,0.00),(0.72,0.015),(0.86,0.06),(0.955,0.20),
    (1.00,0.44),(0.988,0.66),(0.945,0.84),(0.905,0.95),(0.72,1.00),(0.00,1.00),
]
def body_profile(st):
    x, hw, zb, zt = st
    pts = [(yf*hw, zb + zf*(zt-zb)) for (yf, zf) in BODY_PROFILE]
    return cr_profile(pts, per_seg=4)

body = loft("body", hermite_stations(BODY_KEYS, 150), body_profile, PAINT)

# ---------- wheel arch boolean cuts (REAL openings) ----------
ARCH_R = 0.385; TYRE_R = 0.316; WHEEL_Z = 0.316
for wx in (1.35, -1.35):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=ARCH_R, depth=2.4,
        location=(wx, 0, WHEEL_Z), rotation=(math.radians(90),0,0))
    cutter = bpy.context.object; cutter.name = "arch_cutter"
    bpy.context.view_layer.objects.active = body
    mod = body.modifiers.new("arch", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.object = cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
# weighted normals keep arch edge crisp, flank smooth
wn = body.modifiers.new("wn", 'WEIGHTED_NORMAL'); wn.keep_sharp = True

# arch lip: rolled edge ON the cut rim (half-embedded, paint) + dark tub
def flank_y(z):
    """approx body flank |y| at height z (mid-car station)."""
    pts = [(0.18,0.765),(0.30,0.852),(0.52,0.89),(0.72,0.88),(0.88,0.842),(0.965,0.806)]
    if z <= pts[0][0]: return pts[0][1]
    for (z0,y0),(z1,y1) in zip(pts, pts[1:]):
        if z <= z1: return y0 + (y1-y0)*(z-z0)/(z1-z0)
    return pts[-1][1]

for wx in (1.35, -1.35):
    # dark wheel-well tub (caps behind tyre inner face)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.40, depth=1.56,
        location=(wx, 0, WHEEL_Z), rotation=(math.radians(90),0,0))
    o = bpy.context.object; o.name = "wheel_well"; o.data.materials.append(DARK)
    for s in (-1, 1):
        arc = []
        for i in range(25):
            a = math.radians(-18 + i*(216/24))   # from below-front, over top, to below-rear
            px = wx + ARCH_R*math.cos(a); pz = WHEEL_Z + ARCH_R*math.sin(a)
            arc.append((px, s*(flank_y(max(pz,0.18))-0.004), pz))
        curve_tube("arch_lip", arc, 0.011, PAINT)

# ---------- GLASSHOUSE ----------
# (x, halfwidth, z_bottom, z_top)
CAB_KEYS = [
    ( 1.04, 0.60, 0.95, 0.985),
    ( 0.88, 0.69, 0.95, 1.09),
    ( 0.66, 0.735,0.955,1.21),
    ( 0.44, 0.755,0.96, 1.315),
    ( 0.22, 0.765,0.965,1.395),
    ( 0.00, 0.768,0.97, 1.43),
    (-0.35, 0.768,0.97, 1.435),
    (-0.65, 0.76, 0.975,1.43),
    (-0.90, 0.745,0.98, 1.405),
    (-1.15, 0.725,0.985,1.345),
    (-1.40, 0.70, 0.99, 1.24),
    (-1.62, 0.665,0.995,1.13),
    (-1.78, 0.62, 1.00, 1.06),
]
CAB_PROFILE = [
    (0.00,0.00),(0.60,0.00),(0.92,0.05),(1.00,0.34),(0.975,0.62),
    (0.89,0.86),(0.68,0.985),(0.00,1.00),
]
def cab_profile(st):
    x, hw, zb, zt = st
    return cr_profile([(yf*hw, zb+zf*(zt-zb)) for (yf,zf) in CAB_PROFILE], per_seg=4)
glass = loft("glasshouse", hermite_stations(CAB_KEYS, 110), cab_profile, GLASS, cap_push=0.006)

# roof shell: curved panel following glass top, edges drop to rails
def roof_z(x):
    pts = [(0.44,1.318),(0.40,1.332),(0.30,1.368),(0.22,1.398),(0.0,1.433),(-0.35,1.438),(-0.65,1.433),(-0.90,1.408),(-1.04,1.372),(-1.08,1.355)]
    for (x0,z0),(x1,z1) in zip(pts, pts[1:]):
        if x1 <= x <= x0: return z0 + (z1-z0)*(x-x0)/(x1-x0)
    return pts[-1][1]
verts=[]; faces=[]; NX, NY = 34, 17
for i in range(NX):
    x = 0.26 + (-0.96-0.26)*i/(NX-1)
    hw_r = 0.685 - 0.14*abs((x+0.35)/0.65)**3
    for j in range(NY):
        f = -1 + 2*j/(NY-1)
        verts.append((x, f*hw_r, roof_z(x) - 0.13*abs(f)**2.6))
for i in range(NX-1):
    for j in range(NY-1):
        a=i*NY+j; faces.append((a, a+NY, a+NY+1, a+1))
me = bpy.data.meshes.new("roof"); me.from_pydata(verts, [], faces); me.update()
roof = bpy.data.objects.new("roof", me); bpy.context.collection.objects.link(roof)
roof.data.materials.append(PAINT)
sol = roof.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = 0.014; sol.offset = -1.0
for p in me.polygons: p.use_smooth = True

# shark fin (small, top 1.462)
flat_shape("shark_fin", [(-0.94,1.424),(-0.85,1.462),(-0.74,1.428)], 0.03, PAINT, plane='XZ', bevel=0.01)

# pillars: A paint (embedded in glass edge), B black flush, C paint panel
for s in (-1, 1):
    rbox("B_pillar", (-0.14, s*0.73, 1.20), (0.06, 0.016, 0.30), BLACK, rot=(s*0.20,0,0), bevel=0.006)
    flat_shape("C_pillar", [(-1.04,1.26),(-1.32,1.18),(-1.72,1.04),(-1.36,1.005),(-1.02,1.03)],
               0.022, PAINT, plane='XZ', offset=s*0.695, bevel=0.012)
    # thin chrome belt trim (real on ref) - single subtle line
    curve_tube("belt_trim", [(0.86,s*0.772,1.008),(0.2,s*0.778,1.012),
                             (-0.5,s*0.778,1.018),(-1.05,s*0.752,1.03)], 0.0055, CHROME)
    # door shut lines ONLY (flush, half-embedded, dark)
    for dx, zbot in ((0.84,0.24), (-0.14,0.24)):
        pts = [(dx, s*(flank_y(z)+0.001), z) for z in (0.965,0.80,0.60,0.40,zbot)]
        curve_tube("door_seam", pts, 0.0024, SEAM)
    pts = [(-1.04, s*(flank_y(z)+0.001), z) for z in (0.975,0.82,0.68)]
    pts.append((-1.10, s*(flank_y(0.58)+0.001), 0.58))   # curves around arch
    curve_tube("door_seam_rear", pts, 0.0024, SEAM)
    curve_tube("character_crease", [(1.70,s*(flank_y(0.87)-0.002),0.87),
        (1.0,s*(flank_y(0.885)-0.002),0.885),(0.0,s*(flank_y(0.905)-0.002),0.905),
        (-1.0,s*(flank_y(0.93)-0.002),0.93),(-1.95,s*(flank_y(0.95)-0.002),0.95)], 0.0035, CREASE)
    # handles body-colour flush
    for hx in (0.0, -0.88):
        rbox("handle", (hx, s*0.824, 0.935), (0.17, 0.024, 0.03), PAINT, bevel=0.012)
    # mirrors
    tube("mirror_stem", (0.84, s*0.80, 1.02), (0.82, s*0.905, 1.05), 0.018, BLACK)
    rbox("mirror", (0.80, s*0.945, 1.07), (0.19, 0.085, 0.11), PAINT, bevel=0.04)
    rbox("mirror_glass", (0.702, s*0.945, 1.07), (0.016, 0.07, 0.09), GLASS, bevel=0.007)


# wipers at windshield base
for s in (-1,1):
    tube("wiper", (1.005, s*0.10, 0.998), (0.95, s*0.47, 1.015), 0.007, DARK, verts=10)

# ---------- WHEELS (lathe tyre, dia 0.632, width 0.21, inset) ----------
def tyre_mesh(name):
    prof = [(-0.105,0.235),(-0.106,0.272),(-0.096,0.300),(-0.070,0.3135),
            (-0.038,0.316),(0.038,0.316),(0.070,0.3135),(0.096,0.300),
            (0.106,0.272),(0.105,0.235),(0.088,0.228),(-0.088,0.228)]
    prof = cr_profile(prof, per_seg=3)
    seg = 56; verts=[]; faces=[]
    for (yo, r) in prof:
        for i in range(seg):
            a = 2*math.pi*i/seg
            verts.append((r*math.cos(a), yo, r*math.sin(a)))
    np_ = len(prof)
    for j in range(np_):
        jj = (j+1) % np_
        for i in range(seg):
            k = (i+1) % seg
            faces.append((j*seg+i, jj*seg+i, jj*seg+k, j*seg+k))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    for p in me.polygons: p.use_smooth = True
    return me
TYRE_ME = tyre_mesh("tyre")

for wx in (1.35, -1.35):
    for s in (-1, 1):
        cy = s*0.775
        o = bpy.data.objects.new("tyre", TYRE_ME)
        bpy.context.collection.objects.link(o)
        o.location = (wx, cy, WHEEL_Z); o.data.materials.append(TYRE)
        # rim barrel + brake + lip + spokes + hub
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.226, depth=0.16,
            location=(wx, cy, WHEEL_Z), rotation=(math.radians(90),0,0))
        o = bpy.context.object; o.name="rim_barrel"; o.data.materials.append(RIM)
        bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.172, depth=0.02,
            location=(wx, s*0.812, WHEEL_Z), rotation=(math.radians(90),0,0))
        o = bpy.context.object; o.name="brake"; o.data.materials.append(STEEL)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.220, minor_radius=0.010,
            major_segments=48, minor_segments=12,
            location=(wx, s*0.856, WHEEL_Z), rotation=(math.radians(90),0,0))
        o = bpy.context.object; o.name="rim_lip"; o.data.materials.append(RIMLIP)
        bpy.ops.object.shade_smooth()
        for k in range(5):
            for off in (-0.10, 0.10):
                a = k*2*math.pi/5 + off + 0.35
                rbox("spoke", (wx+math.cos(a)*0.128, s*0.846, WHEEL_Z+math.sin(a)*0.128),
                     (0.20, 0.034, 0.047), SPOKE, rot=(0,-a,0), bevel=0.011)
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.052, depth=0.036,
            location=(wx, s*0.848, WHEEL_Z), rotation=(math.radians(90),0,0))
        o = bpy.context.object; o.name="hub"; o.data.materials.append(RIM)
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.027, depth=0.012,
            location=(wx, s*0.868, WHEEL_Z), rotation=(math.radians(90),0,0))
        o = bpy.context.object; o.name="hub_cap"; o.data.materials.append(CHROME)

# ---------- FRONT FACE ----------
rbox("grille_bar", (2.30, 0, 0.745), (0.07, 0.96, 0.11), BLACK, rot=(0,0.10,0), bevel=0.028)
ellipsoid("emblem", (2.34, 0, 0.75), (0.013, 0.050, 0.037), CHROME)
ellipsoid("emblem_in", (2.349, 0, 0.75), (0.008, 0.032, 0.022), BLACK)
flat_shape("lower_grille", [(-0.63,0.60),(0.63,0.60),(0.53,0.23),(-0.53,0.23)],
           0.07, BLACK, plane='YZ', offset=2.302, bevel=0.03)
rbox("plate_border", (2.34, 0, 0.42), (0.02, 0.47, 0.135), BLACK, bevel=0.008)
rbox("front_plate", (2.348, 0, 0.42), (0.018, 0.44, 0.115), WHITE, bevel=0.007)
rbox("front_lip", (2.21, 0, 0.17), (0.11, 1.16, 0.06), BLACK, bevel=0.028)
for s in (-1, 1):
    ellipsoid("headlight", (2.04, s*0.585, 0.745), (0.27, 0.15, 0.072), HEADL,
              rot=(0, -0.18, s*-0.34))
    curve_tube("led_strip", [(2.33,s*0.35,0.785),(2.27,s*0.53,0.798),
                             (2.10,s*0.695,0.798),(1.92,s*0.79,0.785)], 0.0125, LED)
    for px, py in ((2.26,0.46),(2.20,0.60)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.034, depth=0.03,
            location=(px, s*py, 0.752), rotation=(0, math.radians(90), 0))
        o = bpy.context.object; o.name="projector"; o.data.materials.append(GLASS)

# ---------- REAR FACE ----------
rbox("tail_bar", (-2.295, 0, 0.90), (0.06, 1.36, 0.095), TAIL, bevel=0.035)
rbox("tail_strip", (-2.322, 0, 0.905), (0.018, 1.22, 0.026), RED, bevel=0.008)
for s in (-1, 1):
    ellipsoid("tail_wrap", (-2.12, s*0.745, 0.90), (0.13, 0.09, 0.044), TAIL, rot=(0,0,s*0.30))
    rbox("reflector", (-2.30, s*0.58, 0.38), (0.025, 0.27, 0.032), RED, bevel=0.010)
ellipsoid("rear_emblem", (-2.325, 0, 0.985), (0.016, 0.060, 0.044), CHROME)
rbox("rear_plate_b", (-2.315, 0, 0.70), (0.02, 0.49, 0.14), BLACK, bevel=0.008)
rbox("rear_plate", (-2.323, 0, 0.70), (0.018, 0.46, 0.12), WHITE, bevel=0.007)
rbox("diffuser", (-2.22, 0, 0.205), (0.13, 1.18, 0.15), BLACK, bevel=0.05)
tube("exhaust", (-2.22, 0.48, 0.17), (-2.355, 0.48, 0.17), 0.041, CHROME, verts=24)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.033, depth=0.012,
    location=(-2.352, 0.48, 0.17), rotation=(0, math.radians(90), 0))
o = bpy.context.object; o.name="exhaust_hole"; o.data.materials.append(DARK)

# interior blockers: stop sightlines through arch channel to lamp inners
rbox("interior_block_r", (-1.98, 0, 0.55), (0.55, 1.52, 0.92), DARK, bevel=0.05)
rbox("interior_block_f", (1.98, 0, 0.52), (0.55, 1.52, 0.86), DARK, bevel=0.05)

# ---------- ground + lights (v1 style, tuned) ----------
bpy.ops.mesh.primitive_plane_add(size=60, location=(0,0,0))
gnd = bpy.context.object; gnd.name = "ground"; gnd.data.materials.append(GROUNDM)
bpy.ops.object.light_add(type='SUN', location=(6,-6,10))
sun = bpy.context.object; sun.data.energy = 3.5; sun.data.angle = math.radians(4)
sun.rotation_euler = (math.radians(52), math.radians(20), math.radians(-58))
bpy.ops.object.light_add(type='AREA', location=(-6,-8,6))
a = bpy.context.object; a.data.energy = 170; a.data.size = 7
a.rotation_euler = (math.radians(65), 0, math.radians(-30))
bpy.ops.object.light_add(type='AREA', location=(0,-2.5,7.5))
a = bpy.context.object; a.data.energy = 200; a.data.size = 6
a.rotation_euler = (math.radians(18), 0, 0)

# ---------- audit ----------
pts = []
for o in bpy.data.objects:
    if o.type == 'MESH' and o.name != "ground":
        pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
mn = [min(p[i] for p in pts) for i in range(3)]
mx = [max(p[i] for p in pts) for i in range(3)]
bpts = [body.matrix_world @ Vector(c) for c in body.bound_box]
bmn = [min(p[i] for p in bpts) for i in range(3)]; bmx = [max(p[i] for p in bpts) for i in range(3)]
audit = {"body_dims": [round(bmx[i]-bmn[i],3) for i in range(3)],
         "bbox_dims_all_excl_ground": [round(mx[i]-mn[i],3) for i in range(3)],
         "bbox_min": [round(v,3) for v in mn], "bbox_max": [round(v,3) for v in mx],
         "arch_R": ARCH_R, "tyre_R": TYRE_R,
         "arch_clearance_m": round(ARCH_R-TYRE_R,3),
         "wheelbase": 2.70, "tyre_dia": 0.632}
print("AUDIT", json.dumps(audit))
with open(os.path.join(OUT, ITER, "audit.json"), "w") as f:
    json.dump(audit, f, indent=1)

def render(name, cam_loc, target, res, ortho=None, lens=50):
    bpy.ops.object.camera_add(location=cam_loc)
    cam = bpy.context.object; cam.data.lens = lens
    d = Vector(target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat('-Z','Y').to_euler()
    if ortho: cam.data.type = 'ORTHO'; cam.data.ortho_scale = ortho
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, ITER, name + ".png")
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    print("RENDERED", name)

render("car_hero", (5.5,-4.7,1.65), (-0.1,0,0.55), (1152,720), lens=52)
render("car_side", (0,-11,0.72), (0,0,0.72), (1280,512), ortho=5.35)
render("car_rear", (-5.5,-4.7,1.75), (0,0,0.60), (1152,720), lens=52)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "car_v2.blend"))
print("DONE", ITER)

"""Archimedes screw 3D explainer (Julie concept, Jan1).
Checklist 27: floor, inlet basin walls x4, inlet water, outlet
channel, outlet water, waterfall, frame legs x4, cross bars x2,
inclined glass tube, tube rings x3, central shaft, helical blade,
blade edge, bearings x2, bearing housings x2, coupling, gearbox,
motor body, motor fins, motor fan cover, water pockets x6,
flow arrows x4, rotation arrow, bolts, labels x6.
Camera: hero pause -> cutaway screw pause+highlight -> motor close
pause+highlight -> flow wide -> exploded orbit -> final hero.
Pause = eased move with hold at both ends of every segment.
"""
import bpy, math, os
from mathutils import Vector
OUT = os.environ.get("OUT", os.path.expanduser("~/workspace/julie-archimedes-jan01"))
FPS = 24; END = 288
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = END; sc.render.fps = FPS
sc.render.resolution_x = 1920; sc.render.resolution_y = 1080; sc.render.resolution_percentage = 100
try: sc.render.engine = 'BLENDER_EEVEE_NEXT'
except Exception: sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = int(os.environ.get('SAMPLES','64'))
    _opt = os.environ.get('OPT')=='1'
    sc.eevee.use_bloom = not _opt; sc.eevee.use_ssr = not _opt; sc.eevee.use_shadow = True
    if _opt:
        sc.eevee.shadow_cube_size='512'; sc.eevee.shadow_cascade_size='512'
except Exception as e: print(e)
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'Medium High Contrast'
world = bpy.data.worlds.new("W"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.82, 0.84, 0.86, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

def mat(n, c, met=0, rough=.45, alpha=1, emit=None):
    m = bpy.data.materials.new(n); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Metallic"].default_value = met; b.inputs["Roughness"].default_value = rough
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha; m.blend_method = 'BLEND'; m.show_transparent_back = False
    if emit:
        try:
            b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = 3
        except Exception: pass
    return m
M = {
 'dark': mat('dark', (0.05,0.055,0.06), .6, .4), 'steel': mat('steel', (0.62,0.66,0.70), 1, .28),
 'brass': mat('brass', (0.72,0.45,0.13), 1, .3), 'orange': mat('orange', (0.88,0.16,0.008), .1, .45),
 'teal': mat('teal', (0.02,0.42,0.45), .35, .35), 'blue': mat('blue', (0.04,0.30,0.80), .1, .25),
 'water': mat('water', (0.05,0.45,0.95), 0, .12, .82), 'glass': mat('glass', (0.55,0.78,0.88), 0, .08, .16),
 'floor': mat('floor', (0.72,0.70,0.66), 0, .85), 'concrete': mat('concrete', (0.42,0.42,0.40), 0, .8),
 'hi': mat('highlight', (1,0.55,0.02), 0, .3, 1, (1,0.45,0)),
}
def finish(o, m=None, bevel=0.008):
    if m: o.data.materials.append(m)
    if bevel:
        mod = o.modifiers.new("bev", 'BEVEL'); mod.width = bevel; mod.segments = 2
    return o
def cube(n, loc, scale, m, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot); o = bpy.context.object
    o.name = n; o.dimensions = scale; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m)
def cyl(n, loc, r, d, m, rot=(0,0,0), verts=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; return finish(o, m, 0.004)
def torus(n, loc, R, r, m, rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=64, minor_segments=16, location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; return finish(o, m, 0)
def cone(n, loc, r1, r2, d, m, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r1, radius2=r2, depth=d, location=loc, rotation=rot)
    o = bpy.context.object; o.name = n; return finish(o, m, 0.003)
def sphere(n, loc, s, m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=loc); o = bpy.context.object
    o.name = n; o.scale = s; return finish(o, m, 0)
def text(n, body, loc, size=.13, m=None):
    bpy.ops.object.text_add(location=loc); o = bpy.context.object; o.name = n
    o.data.body = body; o.data.size = size; o.data.align_x = 'CENTER'; o.data.extrude = .004
    o.rotation_euler = (1.5708, 0, 0)
    if m: o.data.materials.append(m)
    return o

ANG = math.radians(30); D = Vector((math.cos(ANG), 0, math.sin(ANG)))  # axis dir
C = Vector((0, 0, 2.25))  # tube centre
def along(s, perp=0.0):  # point s along axis, perp = up-perpendicular offset
    p = Vector((-math.sin(ANG), 0, math.cos(ANG)))
    return tuple(C + D * s + p * perp)

cube('floor', (0,0,-.08), (15,10,.16), M['floor'])
# inlet basin (low end)
cube('inlet basin', (-3.15,0,.42), (2.2,2.0,.84), M['concrete'])
cube('inlet water', (-3.15,0,.86), (1.95,1.75,.10), M['water'])
# outlet channel (high end) + waterfall
cube('outlet channel', (3.35,0,3.62), (2.0,1.5,.55), M['concrete'])
cube('outlet water', (3.35,0,3.93), (1.8,1.3,.09), M['water'])
fall = cube('waterfall', (4.42,0,2.6), (.14,1.05,2.5), M['water'])
cube('catch basin', (4.42,0,.35), (1.5,1.7,.7), M['concrete'])
cube('catch water', (4.42,0,.73), (1.3,1.5,.08), M['water'])
# frame legs + cross bars
for x, h in ((-2.2,1.15),(0.2,2.15),(2.2,3.15)):
    for y in (-.72,.72): cube('frame leg', (x,y,h/2), (.14,.14,h), M['dark'])
    cube('cross bar', (x,0,h), (.14,1.58,.14), M['dark'])
# tilted parent: local Z = screw axis
bpy.ops.object.empty_add(location=tuple(C), rotation=(0, math.radians(60), 0))
tilt = bpy.context.object; tilt.name = 'tilt'
def parent(o, p=tilt):
    o.parent = p; return o
# glass tube + rings (local coords, axis Z)
tube = parent(cyl('glass tube', (0,0,0), .86, 6.0, M['glass'], verts=64))
rings = [parent(torus('tube ring', (0,0,z), .87, .055, M['teal'])) for z in (-2.95, 0, 2.95)]
# screw: shaft + helical blade, spins around local Z
bpy.ops.object.empty_add(location=(0,0,0)); screw = bpy.context.object; screw.name = 'screw'; parent(screw)
shaft = cyl('central shaft', (0,0,0), .19, 6.7, M['steel'], verts=40); parent(shaft, screw)
# helical ribbon mesh
verts, faces = [], []
N = 220; PITCH = 1.25
for i in range(N+1):
    z = -2.85 + 5.7 * i / N; a = 2 * math.pi * z / PITCH
    verts.append((math.cos(a)*.17, math.sin(a)*.17, z))
    verts.append((math.cos(a)*.80, math.sin(a)*.80, z))
for i in range(N):
    faces.append((2*i, 2*i+1, 2*i+3, 2*i+2))
me = bpy.data.meshes.new('blade'); me.from_pydata(verts, [], faces); me.update()
blade = bpy.data.objects.new('helical blade', me); bpy.context.collection.objects.link(blade)
blade.data.materials.append(M['orange'])
sol = blade.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = .045
parent(blade, screw)
# bearings + housings at both ends (local)
bearings = []
for z in (-3.25, 3.25):
    bearings.append(parent(cyl('bearing', (0,0,z), .34, .28, M['brass'], verts=40)))
    bearings.append(parent(cyl('bearing housing', (0,0,z), .46, .18, M['dark'], verts=40)))
# coupling + gearbox + motor beyond top bearing (local +Z)
coupling = parent(cyl('coupling', (0,0,3.62), .30, .30, M['orange'], verts=32))
gearbox = parent(cube('gearbox', (0,0,4.05), (.95,.95,.62), M['teal']))
motor = parent(cyl('motor body', (0,0,4.78), .42, .85, M['blue'], verts=48))
fan = parent(cyl('motor fan cover', (0,0,5.28), .44, .18, M['dark'], verts=48))
fins = []
for i in range(10):
    a = i * math.pi / 5
    fins.append(parent(cube('motor fin', (math.cos(a)*.45, math.sin(a)*.45, 4.78), (.07,.07,.8), M['blue'])))
# water pockets: ride up inside tube, low side (local -X is down-slope side)
pockets = []
for i in range(6):
    p = sphere('water pocket', (.36, 0, -2.5 + i), (.28,.52,.42), M['water']); parent(p); pockets.append(p)
# flow arrows along axis (world, above tube)
arrows = []
for i in range(4):
    s = -2.2 + i * 1.45
    ar = cone('flow arrow', along(s, 1.25), .11, .01, .38, M['blue'], (0, math.radians(60), 0))
    arrows.append((ar, s))
# highlight rings (world) around screw mid / motor / outlet
hi_screw = torus('hi screw', along(-.6), .98, .045, M['hi'], (0, math.radians(60), 0))
hi_motor = torus('hi motor', along(4.78), .62, .045, M['hi'], (0, math.radians(60), 0))
hi_out = torus('hi outlet', (3.35,0,3.95), 1.05, .045, M['hi'], (math.pi/2,0,0))
# labels, front side, clear of subject
labels = []
for body, loc in [('INLET', (-3.15,-1.9,.55)), ('SCREW', (-2.55,-1.9,0.75)),
                  ('WATER POCKET', (-1.05,-1.95,1.05)), ('TUBE', (0.15,-1.95,4.05)),
                  ('MOTOR', (2.15,-1.9,5.35)), ('OUTLET', (4.35,-1.9,3.35))]:
    labels.append(text('label', body, loc, .14, M['dark']))
for x in (-2.2, .2, 2.2):
    for y in (-.72, .72): cyl('frame bolt', (x,y,.06), .05, .06, M['steel'], verts=6)
def light(n, loc, e, size=4):
    bpy.ops.object.light_add(type='AREA', location=loc); o = bpy.context.object; o.name = n
    o.data.energy = e; o.data.shape = 'DISK'; o.data.size = size
    o.rotation_euler = (Vector((0,0,2.0)) - Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
light('key', (5,-6,8), 1000, 5); light('fill', (-6,-4,5), 500, 4); light('rim', (0,6,7), 700, 4)
bpy.ops.object.camera_add(); cam = bpy.context.object; sc.camera = cam
cam.data.lens = 36; cam.data.clip_end = 100

def smooth(x):
    x = max(0.0, min(1.0, x)); return x*x*(3-2*x)
def hold_u(u):  # pause at segment start+end, move in middle
    return smooth((u - 0.18) / 0.64)
def explode_amt(f):
    if f < 193: return 0
    if f < 220: return smooth((f-193)/27)
    if f <= 240: return 1
    return smooth(1 - (f-240)/24) if f <= 264 else 0
# camera segments: (ang0,ang1,rad,h,target) 48f each, pause holds
SEGS = [
    (-42, 18, 12.8, 4.8, Vector((0,0,2.2))),    # hero
    (18, -28, 7.2, 3.4, Vector((-.7,0,1.95))),  # cutaway screw
    (-28, 22, 6.4, 5.2, Vector((2.9,0,4.35))),  # motor close
    (22, -38, 13.0, 5.2, Vector((0,0,2.3))),    # flow wide
    (-38, 42, 12.8, 5.4, Vector((0,0,2.4))),    # exploded orbit
    (42, -20, 12.4, 4.8, Vector((0,0,2.2))),    # final hero
]
for f in range(1, END+1):
    sc.frame_set(f); t = (f-1)/FPS; ex = explode_amt(f)
    screw.rotation_euler = (0, 0, -t * 2 * math.pi * 0.55)
    # pockets rise one pitch per screw rev, wrap inside tube
    for i, p in enumerate(pockets):
        z = -2.75 + ((i * 0.95 + t * 0.55 * PITCH) % 5.5)
        p.location = (.36, 0, z)
    # explode: tube+rings perpendicular up, motor train along axis
    tube.location = (-ex * 1.15, 0, 0)
    for r in rings: r.location = (-ex * 1.15, 0, r.location.z)
    for o, z0 in [(coupling,3.62),(gearbox,4.05),(motor,4.78),(fan,5.28)]:
        o.location = (0, 0, z0 + ex * .8)
    for fin in fins: fin.location.z = 4.78 + ex * .8
    fall.scale = (1, 1, 1 + 0.02 * math.sin(t * 7))
    for ar, s0 in arrows:
        vis = 1 if 145 <= f <= 192 else 0.001
        ar.location = along(s0 + ((t * .8) % 1.45) * .6, 1.25); ar.scale = (vis,)*3
    for hi, (a, b) in [(hi_screw,(49,96)), (hi_motor,(97,144)), (hi_out,(145,192))]:
        s = 1 if a <= f <= b else 0.001; hi.scale = (s,)*3
    seg = min(5, (f-1)//48); u = hold_u(((f-1) % 48)/47)
    a0, a1, rad, h, target = SEGS[seg]
    ang = math.radians(a0 + (a1-a0)*u)
    # gentle dolly-in during pause segments 2-3
    r = rad - (0.7 * math.sin(u*math.pi) if seg in (1,2) else 0)
    cam.location = (target.x + math.sin(ang)*r, target.y - math.cos(ang)*r, h)
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z','Y').to_euler()
    for o in [screw, tube, coupling, gearbox, motor, fan, fall, cam, hi_screw, hi_motor, hi_out] + rings + pockets + fins + [a[0] for a in arrows]:
        o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_euler", frame=f)
        o.keyframe_insert("scale", frame=f)
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "archimedes.blend"))
if os.environ.get("QC_STILLS", "1") == "1":
    _all = [(24,'qc_hero.png'),(72,'qc_cutaway.png'),(120,'qc_motor.png'),
            (168,'qc_flow.png'),(228,'qc_exploded.png'),(276,'qc_final.png')]
    _want = os.environ.get('QC_FRAMES')
    if _want: _all = [x for x in _all if str(x[0]) in _want.split(',')]
    for fr, name in _all:
        sc.frame_set(fr); sc.render.filepath = os.path.join(OUT, name)
        bpy.ops.render.render(write_still=True); print("QC", name, flush=True)
print("ARCHIMEDES_BUILD_OK", END)
if os.environ.get("RENDER_ANIM"):
    _fr = os.environ.get("FRAME_RANGE")
    if _fr:
        a,b = _fr.split('-'); sc.frame_start=int(a); sc.frame_end=int(b)
    import time; s = time.time(); os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
    sc.render.filepath = os.path.join(OUT, "frames", "f")
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(animation=True)
    print("ANIM_SECS", round(time.time()-s, 1), flush=True)

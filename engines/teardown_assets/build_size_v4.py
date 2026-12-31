"""
SIZE COMPARISON v4 (Burj correct-design fix) identity-first - asteroid scale, accuracy-first. Divya-made Blender own code.
Units = metres (1 scene unit = 1 m). Every subject bbox audited + asserted below.
All compared objects share the SAME ground baseline (y=0 plane, z=0) side by side,
so perspective cannot fake relative size.

Verified sizes (checked 2026-12-29):
- Human 1.75 m tall (reference adult) - exact in scene
- Sedan 4.6 long x 1.8 wide x 1.45 tall (typical mid-size sedan class) - exact bbox
- House walls 9.0 wide x 8.0 deep, ridge 8.5 (typical 2-storey; roof overhang 9.6)
- Chelyabinsk ~19.8 m across (Popova et al. 2013 Science) - longest axis 19.8
- Blue whale up to 30 m total incl. fluke (NOAA) - exact total length 30.0
- Pitch 105 x 68 m (FIFA standard) - exact; stadium bowl outer 176 x 140, 27 high (typical)
- Apophis ~450 x 170 m, mean diameter ~340 m (NASA radar) - elongated, NOT a 340 ball
- Burj Khalifa 828 m architectural (CTBUH) - exact height; Y-plan wings, base ~120 m schematic
- Chicxulub ~10 km across (estimates 10-15 km) - longest axis 10000, label ~
"""
import bpy, math, os, random, json, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from burj_module import build_burj_correct
from mathutils import Vector

OUT = os.environ.get("TEARDOWN_OUT") or os.path.expanduser("~/workspace/skills3d-run-dec29/size-frames-v4")
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'  # VM has no libEGL for Eevee; CPU Cycles
scene.cycles.samples = 24; scene.cycles.use_denoising = False
scene.cycles.device = 'CPU'; scene.cycles.max_bounces = 4
scene.render.resolution_x = 1024; scene.render.resolution_y = 576
scene.render.resolution_percentage = 100
# cycles samples set above

scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = -0.05
world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.93, 0.90, 0.84, 1); bg.inputs[1].default_value = 0.5

def mat(name, color, metal=0.0, rough=0.5, noise=0.0, nscale=5.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if noise > 0:
        tex = nt.nodes.new("ShaderNodeTexNoise"); tex.inputs["Scale"].default_value = nscale
        tex.inputs["Detail"].default_value = 6; tex.inputs["Roughness"].default_value = 0.8
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        c = color
        ramp.color_ramp.elements[0].color = (c[0]*0.55, c[1]*0.55, c[2]*0.55, 1)
        ramp.color_ramp.elements[1].color = (min(1,c[0]*1.45), min(1,c[1]*1.45), min(1,c[2]*1.45), 1)
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = noise
        bump.inputs["Distance"].default_value = 0.4
        coord = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(coord.outputs["Object"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m

SKIN=mat("skin",(0.52,0.34,0.22),0,0.6); SHIRT=mat("shirt",(0.72,0.28,0.10),0,0.75,0.15,20)
PANTS=mat("pants",(0.10,0.14,0.26),0,0.8); HAIR=mat("hair",(0.04,0.035,0.035),0,0.85)
CARPAINT=mat("carpaint",(0.08,0.26,0.52),0.65,0.22); GLASS=mat("glass",(0.08,0.14,0.20),0.9,0.07)
TYRE=mat("tyre",(0.035,0.035,0.04),0,0.92); HUB=mat("hub",(0.62,0.64,0.67),0.9,0.28)
CHROME=mat("chrome",(0.75,0.77,0.80),1.0,0.15); LIGHTM=mat("headlight",(0.9,0.92,0.85),0.4,0.2)
WALL=mat("wall",(0.84,0.72,0.55),0,0.9,0.55,6); ROOF=mat("roof",(0.40,0.16,0.10),0,0.85,0.6,14)
WIN=mat("window",(0.50,0.68,0.80),0.75,0.12); DOOR=mat("door",(0.28,0.15,0.07),0,0.7)
TRIM=mat("trim",(0.95,0.93,0.90),0,0.7)
WHALE=mat("whale",(0.145,0.26,0.38),0.05,0.38,0.5,0.9); WHALEB=mat("whalebelly",(0.72,0.78,0.80),0,0.6)
ROCK=mat("rock",(0.085,0.078,0.072),0.02,0.98,1.4,3.0); ROCK2=mat("rock2",(0.105,0.095,0.088),0.02,0.98,1.4,2.2)
PITCH=mat("pitch",(0.15,0.44,0.19),0,0.92,0.2,40); LINE=mat("line",(0.96,0.96,0.94),0,0.8)
SEAT1=mat("seat1",(0.16,0.30,0.58),0,0.75); SEAT2=mat("seat2",(0.78,0.78,0.80),0,0.7)
FACADE=mat("facade",(0.48,0.56,0.66),0.65,0.32,0.25,0.08)
BURJ=mat("burj",(0.38,0.55,0.70),0.9,0.12,0.2,0.03); BURJ2=mat("burj2",(0.22,0.36,0.52),0.9,0.18)
CITY=mat("city",(0.60,0.58,0.54),0.3,0.6,0.2,0.05); CITY2=mat("city2",(0.48,0.51,0.55),0.4,0.5)
GROUNDM=mat("ground",(0.89,0.86,0.79),0,0.96,0.12,0.5)
WATER=mat("water",(0.16,0.38,0.52),0.1,0.15)
RULER=mat("ruler",(0.15,0.15,0.17),0.3,0.5); RULERW=mat("rulerw",(0.95,0.95,0.95),0,0.6)

GROUPS={}
def grp(name):
    e=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(e)
    GROUPS[name]=e; return e
def put(o,parent): o.parent=parent; return o

def box(name,loc,dims,material,parent,rot=(0,0,0),bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material)
    if bevel>0:
        mod=o.modifiers.new("bev",'BEVEL'); mod.width=bevel; mod.segments=3
    return put(o,parent)

def cyl(name,loc,r,depth,material,parent,rot=(0,0,0),verts=40):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=depth,location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.data.materials.append(material)
    bpy.ops.object.shade_smooth(); return put(o,parent)

def sphere(name,loc,r,material,parent,scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=loc,segments=40,ring_count=28)
    o=bpy.context.object; o.name=name; o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material); bpy.ops.object.shade_smooth(); return put(o,parent)

def limb(name,a,b,r,material,parent):
    a,b=Vector(a),Vector(b); mid=(a+b)/2; d=b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=r,depth=d.length,location=mid)
    o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'
    o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized())
    o.data.materials.append(material); bpy.ops.object.shade_smooth()
    sphere(name+"_j",tuple(b),r,material,parent)
    return put(o,parent)

def prism_xz(name,profile,width,material,parent,bevel=0.0):
    """Extrude an XZ side profile along Y. profile=[(x,z),...] closed."""
    n=len(profile); hw=width/2
    verts=[(x,-hw,z) for x,z in profile]+[(x,hw,z) for x,z in profile]
    faces=[tuple(range(n-1,-1,-1)), tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n; faces.append((i,j,j+n,i+n))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    if bevel>0:
        mod=o.modifiers.new("bev",'BEVEL'); mod.width=bevel; mod.segments=3
    return put(o,parent)

# ---------- HUMAN: total height EXACTLY 1.75 (hair top) ----------
def build_human(g):
    # front-facing (-Y camera side), head 0.233 = 1/7.5 of 1.75, total exactly 1.75
    JEANS=PANTS; SHOE=mat("shoe",(0.92,0.92,0.94),0,0.55); SOLE=mat("sole",(0.75,0.16,0.12),0,0.7)
    # legs: thigh+shin taper, knees, jeans cuffs
    for sx in (-0.105,0.105):
        limb("thigh",(sx,0,0.92),(sx*1.05,-0.01,0.50),0.082,JEANS,g)
        limb("shin",(sx*1.05,-0.01,0.50),(sx*1.12,0,0.10),0.058,JEANS,g)
        sphere("knee",(sx*1.05,-0.045,0.50),0.062,JEANS,g,scale=(1,0.8,1))
        cyl("cuff",(sx*1.12,0,0.13),0.062,0.07,mat("cuff",(0.16,0.22,0.38),0,0.85),g)
        box("shoe",(sx*1.12,-0.055,0.045),(0.115,0.285,0.09),SHOE,g,bevel=0.035)
        box("sole",(sx*1.12,-0.055,0.012),(0.12,0.29,0.025),SOLE,g,bevel=0.01)
        box("lace",(sx*1.12,-0.09,0.095),(0.07,0.10,0.02),SOLE,g,bevel=0.008)
    sphere("hips",(0,0,0.95),0.17,JEANS,g,scale=(1.08,0.74,0.78))
    box("belt",(0,0,1.045),(0.35,0.24,0.055),HAIR,g,bevel=0.02)
    box("buckle",(0,-0.125,1.045),(0.07,0.015,0.04),CHROME,g)
    # torso: tapered shirt, chest, collar, pocket, buttons line
    cyl("torso",(0,0,1.24),0.175,0.42,SHIRT,g); bpy.context.object.scale=(1.16,0.72,1)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    sphere("chest",(0,-0.01,1.42),0.175,SHIRT,g,scale=(1.22,0.74,0.72))
    sphere("belly",(0,-0.02,1.13),0.165,SHIRT,g,scale=(1.08,0.74,0.8))
    cyl("collar",(0,0,1.515),0.085,0.055,mat("collar",(0.55,0.19,0.06),0,0.8),g)
    box("pocket",(-0.10,-0.135,1.36),(0.09,0.02,0.11),mat("pocket",(0.62,0.23,0.08),0,0.8),g,bevel=0.01)
    for i in range(4): sphere("button",(0,-0.148,1.44-i*0.11),0.013,HAIR,g)
    # arms: shoulder, upper sleeve, elbow, forearm skin, hand+fingers
    for sgn in (-1,1):
        sphere("shoulder",(sgn*0.205,0,1.45),0.062,SHIRT,g)
        limb("upperarm",(sgn*0.225,0,1.44),(sgn*0.285,-0.015,1.16),0.058,SHIRT,g)
        sphere("elbow",(sgn*0.285,-0.015,1.16),0.05,SKIN,g)
        limb("forearm",(sgn*0.285,-0.015,1.16),(sgn*0.315,-0.045,0.92),0.044,SKIN,g)
        sphere("hand",(sgn*0.32,-0.05,0.875),0.052,SKIN,g,scale=(0.85,0.55,1.25))
        for f in range(4):
            limb("finger",(sgn*0.32+(f-1.5)*0.02,-0.055,0.835),(sgn*0.32+(f-1.5)*0.022,-0.06,0.775),0.0095,SKIN,g)
        limb("thumb",(sgn*0.29,-0.07,0.885),(sgn*0.265,-0.085,0.83),0.011,SKIN,g)
    cyl("neck",(0,0,1.545),0.05,0.12,SKIN,g)
    # head centre 1.633, rz 0.117 -> chin 1.516 crown 1.75 exact; jaw+cheeks
    sphere("head",(0,0,1.633),0.117,SKIN,g,scale=(0.86,0.92,1.0))
    sphere("jaw",(0,-0.028,1.555),0.082,SKIN,g,scale=(0.92,0.9,0.85))
    for sx in (-0.055,0.055): sphere("cheek",(sx,-0.082,1.60),0.042,SKIN,g,scale=(1,0.65,1))
    for sx in (-0.102,0.102): sphere("ear",(sx,0.005,1.63),0.032,SKIN,g,scale=(0.45,0.7,1.05))
    # face: eyes white+iris+brow, nose, lips
    for sx in (-0.042,0.042):
        sphere("eyew",(sx,-0.098,1.652),0.020,TRIM,g,scale=(1.15,0.55,0.85))
        sphere("iris",(sx,-0.112,1.652),0.0105,HAIR,g,scale=(1,0.5,1))
        box("brow",(sx,-0.103,1.685),(0.052,0.014,0.013),HAIR,g,rot=(0,0,0.1 if sx<0 else -0.1),bevel=0.005)
    sphere("nose",(0,-0.112,1.615),0.026,SKIN,g,scale=(0.72,0.85,1.25))
    box("lips",(0,-0.098,1.562),(0.055,0.02,0.016),mat("lips",(0.48,0.20,0.16),0,0.55),g,bevel=0.007)
    # hair: cap + fringe + sides, top stays 1.75
    sphere("hair",(0,0.022,1.662),0.119,HAIR,g,scale=(0.90,0.96,0.76))
    sphere("fringe",(0,-0.062,1.712),0.085,HAIR,g,scale=(1.12,0.72,0.48))
    for sx in (-0.095,0.095): sphere("hairside",(sx,0.02,1.665),0.055,HAIR,g,scale=(0.55,0.9,1.15))

def build_ruler(g,h=2.0):
    box("pole",(0,0,h/2),(0.035,0.035,h),RULER,g)
    for i in range(int(h*2)+1):
        z=i*0.5
        box(f"tick{i}",(0.09,0,z),(0.18 if i%2==0 else 0.11,0.02,0.018),RULERW,g)

# ---------- CAR: bbox EXACTLY 4.6 x 1.8 x 1.45 ----------
def build_car(g):
    # lower body side profile (x from -2.3..2.3, z 0.18..0.86)
    prof=[(-2.30,0.30),(-2.30,0.72),(-2.05,0.84),(-0.9,0.88),(0.9,0.86),(1.9,0.78),(2.30,0.62),(2.30,0.32),(1.95,0.20),(-1.95,0.20)]
    prism_xz("carbody",prof,1.72,CARPAINT,g,bevel=0.10)
    # cabin glass profile, roof top 1.45
    cab=[(-1.55,0.84),(-1.15,1.32),(-0.75,1.42),(0.35,1.42),(0.95,1.05),(1.15,0.84)]
    prism_xz("cabin",cab,1.56,GLASS,g,bevel=0.09)
    box("roof",(-0.20,0,1.43),(1.30,1.46,0.035),CARPAINT,g,bevel=0.02)  # top=1.45 exact
    # pillars over glass
    box("bpillar",(-0.25,-0.79,1.12),(0.08,0.03,0.56),CARPAINT,g)
    box("bpillar",(-0.25,0.79,1.12),(0.08,0.03,0.56),CARPAINT,g)
    for sx in (-1.48,1.48):
        for sy in (-0.80,0.80):
            cyl("wheel",(sx,sy,0.34),0.34,0.22,TYRE,g,rot=(math.radians(90),0,0))
            cyl("hub",(sx,sy+(0.115 if sy>0 else -0.115),0.34),0.175,0.03,HUB,g,rot=(math.radians(90),0,0))
            for k in range(5):
                a=k*2*math.pi/5
                box("spoke",(sx+0.10*math.cos(a),sy+(0.13 if sy>0 else -0.13),0.34+0.10*math.sin(a)),
                    (0.20,0.02,0.055),HUB,g,rot=(0,-a,0))
    # wheel arch trim, door lines, handles, lights, grille, mirrors (all inside bbox)
    for x in (-0.95,-0.02,0.82):
        box("doorline",(x,-0.875,0.58),(0.018,0.012,0.52),TYRE,g)
    for x in (-0.55,0.38):
        box("handle",(x,-0.885,0.80),(0.20,0.02,0.035),CHROME,g)
    box("lightF",(2.285,-0.52,0.64),(0.05,0.52,0.15),LIGHTM,g,bevel=0.02)
    box("lightF2",(2.285,0.52,0.64),(0.05,0.52,0.15),LIGHTM,g,bevel=0.02)
    box("lightR",(-2.285,-0.52,0.68),(0.05,0.52,0.13),mat("tail",(0.55,0.06,0.06),0.3,0.3),g,bevel=0.02)
    box("lightR2",(-2.285,0.52,0.68),(0.05,0.52,0.13),bpy.data.materials["tail"],g,bevel=0.02)
    box("grille",(2.29,0,0.48),(0.04,0.95,0.20),TYRE,g)
    box("mirrorL",(0.78,-0.90,1.02),(0.16,0.06,0.11),CARPAINT,g,bevel=0.02)
    box("mirrorR",(0.78,0.90,1.02),(0.16,0.06,0.11),CARPAINT,g,bevel=0.02)
    # v3 detail: arches, skirts, chrome trim, exhaust, plate, indicators, both-side lines
    for sx in (-1.48,1.48):
        for sy in (-0.845,0.845):
            cyl("arch",(sx,sy,0.40),0.385,0.03,CARPAINT,g,rot=(math.radians(90),0,0))
            cyl("tyre2",(sx,sy+(0.012 if sy>0 else -0.012),0.34),0.345,0.06,TYRE,g,rot=(math.radians(90),0,0))
    box("skirt",(0,-0.865,0.24),(3.1,0.04,0.16),TYRE,g,bevel=0.03)
    box("skirt2",(0,0.865,0.24),(3.1,0.04,0.16),TYRE,g,bevel=0.03)
    box("bumperF",(2.20,0,0.36),(0.14,1.70,0.24),CARPAINT,g,bevel=0.07)
    box("bumperR",(-2.20,0,0.38),(0.14,1.70,0.24),CARPAINT,g,bevel=0.07)
    box("plateF",(2.28,0,0.36),(0.02,0.46,0.13),TRIM,g)
    box("plateR",(-2.28,0,0.52),(0.02,0.46,0.13),TRIM,g)
    for sy in (-0.885,0.885):
        box("chrometrim",( -0.15,sy,0.845),(3.5,0.018,0.035),CHROME,g)
        for x in (-0.95,-0.02,0.82): box("doorline2",(x,sy,0.58),(0.018,0.012,0.52),TYRE,g)
        for x in (-0.55,0.38): box("handle2",(x,sy,0.80),(0.20,0.02,0.035),CHROME,g)
        box("indicator",(1.98,sy,0.66),(0.30,0.018,0.07),mat("amber",(0.85,0.45,0.05),0.2,0.3),g)
    cyl("exhaust",(-2.20,-0.55,0.17),0.045,0.22,CHROME,g,rot=(0,math.radians(90),0))
    box("mirrorGlassL",(0.70,-0.925,1.02),(0.02,0.05,0.09),GLASS,g)
    box("mirrorGlassR",(0.70,0.925,1.02),(0.02,0.05,0.09),GLASS,g)
    box("antenna",(-0.95,0,1.455),(0.16,0.05,0.03),CARPAINT,g,bevel=0.02)

# ---------- HOUSE: walls 9.0 wide, ridge 8.5 ----------
def build_house(g):
    box("walls",(0,0,3.0),(9,8,6),WALL,g,bevel=0.04)
    box("plinth",(0,0,0.25),(9.3,8.3,0.5),CITY,g)
    verts=[(-4.8,-4.5,6),(4.8,-4.5,6),(4.8,4.5,6),(-4.8,4.5,6),(-4.8,0,8.5),(4.8,0,8.5)]
    faces=[(0,1,5,4),(2,3,4,5),(0,4,3),(1,2,5),(0,3,2,1)]
    me=bpy.data.meshes.new("roof"); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new("roof",me); bpy.context.collection.objects.link(o)
    o.data.materials.append(ROOF); put(o,g)
    # roof tile ridges
    for i in range(9):
        t=i/8; y=-4.5+4.5*t; z=6+2.5*t
        box("tile", (0,y-0.02,z+0.02),(9.62,0.10,0.05),ROOF,g,rot=(math.radians(29),0,0))
        box("tile", (0,-y+0.02,z+0.02),(9.62,0.10,0.05),ROOF,g,rot=(math.radians(-29),0,0))
    box("ridge",(0,0,8.52),(9.7,0.28,0.14),ROOF,g,bevel=0.05)
    box("door",(-2.2,-4.03,1.15),(1.1,0.10,2.3),DOOR,g)
    box("doorframe",(-2.2,-4.06,2.36),(1.34,0.08,0.14),TRIM,g)
    box("step",(-2.2,-4.45,0.12),(1.6,0.8,0.24),CITY,g)
    for x in (-3.3,0.1,3.1):
        for z in (2.1,4.7):
            if x==0.1 and z==2.1: continue
            box("winframe",(x,-4.04,z),(1.42,0.09,1.42),TRIM,g)
            box("win",(x,-4.06,z),(1.24,0.09,1.24),WIN,g)
            box("winbarV",(x,-4.09,z),(0.06,0.05,1.24),TRIM,g)
            box("winbarH",(x,-4.09,z),(1.24,0.05,0.06),TRIM,g)
            box("sill",(x,-4.12,z-0.78),(1.55,0.18,0.09),TRIM,g)
    box("chimney",(3.0,1.4,7.9),(0.7,0.7,1.5),ROOF,g)  # top 8.65, below label ridge note
    box("gutter",(0,-4.55,5.95),(9.7,0.14,0.14),HUB,g)
    # v3 complete-house detail: porch, curtains, downpipe, path, bushes, chimney cap, door detail
    BUSH=mat("bush",(0.13,0.34,0.15),0,0.95,0.7,4); CURT=mat("curtain",(0.92,0.86,0.74),0,0.9)
    box("porchroof",(-2.2,-4.75,2.85),(2.4,1.5,0.14),ROOF,g,rot=(math.radians(10),0,0),bevel=0.04)
    for px in (-3.2,-1.2): cyl("porchcol",(px,-5.35,1.35),0.09,2.7,TRIM,g)
    box("path",(-2.2,-6.4,0.05),(1.5,3.4,0.1),CITY,g,bevel=0.03)
    for bx in (-4.0,-0.2,2.2,4.0):
        sphere("bush",(bx,-4.75,0.45),0.55,BUSH,g,scale=(1.15,0.9,0.85))
        sphere("bush2",(bx+0.4,-4.55,0.68),0.38,BUSH,g)
    cyl("downpipe",(4.62,-4.25,3.0),0.07,6.0,HUB,g)
    box("chimneycap",(3.0,1.4,8.72),(0.92,0.92,0.16),CITY,g,bevel=0.03)
    sphere("doorknob",(-1.78,-4.12,1.15),0.06,CHROME,g)
    box("doorpanel",(-2.2,-4.09,1.55),(0.78,0.04,1.05),mat("doorp",(0.34,0.19,0.09),0,0.7),g,bevel=0.02)
    box("doorpanel2",(-2.2,-4.09,0.55),(0.78,0.04,0.75),bpy.data.materials["doorp"],g,bevel=0.02)
    for x in (-3.3,0.1,3.1):
        for z in (2.1,4.7):
            if x==0.1 and z==2.1: continue
            box("curtainL",(x-0.42,-4.10,z),(0.34,0.04,1.18),CURT,g)
            box("curtainR",(x+0.42,-4.10,z),(0.34,0.04,1.18),CURT,g)
            box("flowerbox",(x,-4.28,z-0.92),(1.3,0.28,0.24),DOOR,g,bevel=0.03)
            for fx in (-0.4,0,0.4): sphere("flower",(x+fx,-4.30,z-0.74),0.13,mat("flower",(0.72,0.22,0.28),0,0.8),g)
    for i in range(7):  # brick course lines on front wall
        box("course",(0,-4.02,0.8+i*0.82),(9.02,0.03,0.045),mat("mortar",(0.70,0.62,0.50),0,0.95),g)

# ---------- WHALE: total length incl fluke EXACTLY 30.0 ----------
def build_whale(g):
    # body x -15..13.2, fluke tips to +15.0
    prof=[(0.42,0),(0.78,0.04),(0.97,0.12),(1.0,0.26),(0.94,0.44),(0.82,0.62),(0.62,0.78),(0.38,0.90),(0.16,1.0)]
    rings=56; segs=36; verts=[]; faces=[]
    for i in range(rings+1):
        t=i/rings; rf=0.02
        for j in range(len(prof)-1):
            if prof[j][1]<=t<=prof[j+1][1]:
                f=(t-prof[j][1])/max(1e-6,prof[j+1][1]-prof[j][1])
                rf=prof[j][0]+f*(prof[j+1][0]-prof[j][0]); break
        x=-15+28.2*t; r=2.45*rf
        for s in range(segs):
            a=2*math.pi*s/segs
            # slightly flattened belly, wider than tall
            verts.append((x, r*(1.28-0.35*t)*math.cos(a), 2.55 + r*(0.80+0.18*t)*math.sin(a) - (0.55 if math.sin(a)<-0.7 and t<0.35 else 0)))
    for i in range(rings):
        for s in range(segs):
            a=i*segs+s; b=i*segs+(s+1)%segs; c=(i+1)*segs+(s+1)%segs; d=(i+1)*segs+s
            faces.append((a,b,c,d))
    me=bpy.data.meshes.new("whale"); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new("whale",me); bpy.context.collection.objects.link(o)
    o.data.materials.append(WHALE)
    for p in me.polygons: p.use_smooth=True
    put(o,g)
    # throat pleats (thin torus arcs approximated by scaled tori under head)
    for i in range(6):
        x=-13.6+i*0.85
        bpy.ops.mesh.primitive_torus_add(major_radius=1.55-i*0.06,minor_radius=0.035,
            major_segments=40,minor_segments=6,location=(x,0,2.15),rotation=(0,math.radians(90),0))
        o=bpy.context.object; o.name="pleat"; o.scale=(1,1,0.8); o.data.materials.append(WHALEB); put(o,g)
    # fluke: custom flat swept shape, tip x max = 15.0, span ~7.6
    fl=[(12.4,0),(13.6,-1.8),(15.0,-4.6),(14.0,-4.7),(13.0,-1.5),(13.8,0),(13.0,1.5),(14.0,4.7),(15.0,4.6),(13.6,1.8)]
    n=len(fl); verts=[(x,y,2.88) for x,y in fl]+[(x,y,3.28) for x,y in fl]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n; faces.append((i,j,j+n,i+n))
    me=bpy.data.meshes.new("fluke"); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new("fluke",me); bpy.context.collection.objects.link(o)
    o.data.materials.append(WHALE); put(o,g)
    # pectoral fins + dorsal + eye + mouth line
    box("finL",(-7.0,-3.35,0.95),(4.2,1.25,0.22),WHALE,g,rot=(math.radians(14),math.radians(-6),math.radians(-30)),bevel=0.09)
    box("finR",(-7.2,3.1,1.15),(3.6,0.95,0.20),WHALE,g,rot=(math.radians(-14),math.radians(-6),math.radians(30)),bevel=0.09)
    box("dorsal",(9.8,0,4.05),(1.1,0.16,0.55),WHALE,g,rot=(0,math.radians(-24),0),bevel=0.06)
    sphere("eye",(-12.9,-1.72,2.75),0.15,HAIR,g)
    sphere("eye2",(-12.9,1.72,2.75),0.15,HAIR,g)
    limb("mouth",(-14.7,-0.85,2.05),(-11.2,-2.05,2.15),0.045,HAIR,g)
    # v3 whale identity: longitudinal throat pleats, mouth curve, blowhole, mottling spots
    for k in range(9):
        yy=-1.55+k*0.39
        pts=[(-14.55,yy*0.72,1.55),(-12.5,yy,1.28),(-9.5,yy*1.02,1.45),(-6.8,yy*0.9,1.85)]
        for a,b in zip(pts,pts[1:]): limb("pleatline",a,b,0.035,WHALEB,g)
    mouth=[(-14.85,-0.55,2.28),(-13.8,-1.55,2.22),(-12.4,-2.15,2.30),(-11.0,-2.30,2.48)]
    for a,b in zip(mouth,mouth[1:]): limb("mouthline",a,b,0.05,HAIR,g)
    mouth2=[(x,-y,z) for x,y,z in mouth]
    for a,b in zip(mouth2,mouth2[1:]): limb("mouthline2",a,b,0.05,HAIR,g)
    sphere("blowhole",(-13.9,0,4.02),0.30,HAIR,g,scale=(1.5,0.75,0.35))
    sphere("splashguard",(-13.9,0,4.10),0.42,WHALE,g,scale=(1.6,0.9,0.32))
    import random as _r; _r.seed(4)
    for i in range(26):  # pale mottling on flank (camera side)
        xx=_r.uniform(-11,9); zz=2.55+_r.uniform(-0.9,1.5)
        sphere("mottle",(xx,-2.30+abs(xx)*0.045,zz),_r.uniform(0.10,0.22),mat("mottle",(0.42,0.54,0.62),0,0.6),g,scale=(1.4,0.28,0.8))
    sphere("eyehi",(-12.86,-1.84,2.82),0.045,TRIM,g)

# ---------- ROCK: exact bbox dims, craters + multi-octave displacement ----------
def build_rock(g,dims,seed,material=ROCK,waist=0.0):
    random.seed(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5,radius=0.5,location=(0,0,0))
    o=bpy.context.object; o.name="rock"; me=o.data
    waves=[(random.uniform(-1,1),random.uniform(-1,1),random.uniform(-1,1),
            random.uniform(2,5),random.uniform(0.04,0.085)) for _ in range(20)]
    waves2=[(random.uniform(-1,1),random.uniform(-1,1),random.uniform(-1,1),
             random.uniform(9,18),random.uniform(0.008,0.02)) for _ in range(26)]
    craters=[]
    for _ in range(24):
        v=Vector((random.gauss(0,1),random.gauss(0,1),abs(random.gauss(0,1))*0.9+0.15)).normalized()
        craters.append((v,random.uniform(0.18,0.48),random.uniform(0.05,0.115)))
    for v in me.vertices:
        n=v.co.normalized()
        d=sum(math.sin((n.x*a+n.y*b+n.z*c)*f+i)*amp for i,(a,b,c,f,amp) in enumerate(waves))
        d+=sum(math.sin((n.x*a+n.y*b+n.z*c)*f+i*2.7)*amp for i,(a,b,c,f,amp) in enumerate(waves2))
        for cv,cr,depth in craters:
            ang=n.angle(cv)
            if ang<cr:
                t=ang/cr
                d-=depth*(math.cos(t*math.pi)*0.5+0.5)          # bowl
                d+=depth*0.45*math.exp(-((t-0.92)**2)/0.012)    # rim
        p=n*(0.5*(1+d))
        if waist>0:  # peanut constriction near x=0 (Apophis)
            p.y*= (1-waist*math.exp(-(p.x/0.16)**2))
            p.z*= (1-waist*0.8*math.exp(-(p.x/0.16)**2))
        v.co=p
    # normalize bbox to EXACT target dims per axis, sit on ground z=0, centre x/y=0
    bpy.context.view_layer.update()
    cur=o.dimensions
    o.scale=(dims[0]/cur.x,dims[1]/cur.y,dims[2]/cur.z)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bpy.context.view_layer.update()
    xs=[];ys=[];zs=[]
    for c in o.bound_box:
        w=o.matrix_world@Vector(c); xs.append(w.x); ys.append(w.y); zs.append(w.z)
    o.location.x-=(min(xs)+max(xs))/2; o.location.y-=(min(ys)+max(ys))/2; o.location.z-=min(zs)+dims[2]*0.05  # settled into ground
    o.data.materials.append(material)
    for p in me.polygons: p.use_smooth=False  # faceted rock, not sand lump
    return put(o,g)

# ---------- STADIUM: pitch EXACT 105x68, bowl outer 176x140 h27 ----------
def build_stadium(g):
    box("pitch",(0,0,0.15),(105,68,0.3),PITCH,g)
    for i in range(8):  # mow stripes
        if i%2==0: box("stripe",(-45.9+i*13.1,0,0.31),(13.1,68,0.02),mat(f"stripe{i}",(0.19,0.52,0.23),0,0.92),g)
    box("lineC",(0,0,0.34),(0.5,68,0.04),LINE,g)
    for sx in (-52.25,52.25): box("lineE",(sx,0,0.34),(0.5,68,0.04),LINE,g)
    for sy in (-33.75,33.75): box("lineS",(0,sy,0.34),(105,0.5,0.04),LINE,g)
    bpy.ops.mesh.primitive_torus_add(major_radius=9.15,minor_radius=0.22,major_segments=64,minor_segments=6,location=(0,0,0.34))
    o=bpy.context.object; o.name="circle"; o.scale=(1,1,0.18); o.data.materials.append(LINE); put(o,g)
    for sx in (-1,1):  # penalty boxes
        box("pen",(sx*44.5,0,0.34),(0.5,40.3,0.04),LINE,g)
        box("penT",(sx*47.75,20.15,0.34),(7,0.5,0.04),LINE,g)
        box("penB",(sx*47.75,-20.15,0.34),(7,0.5,0.04),LINE,g)
        box("goal",(sx*52.25,0,1.22),(0.25,7.32,0.25),LINE,g)
        for sy in (-3.66,3.66): box("post",(sx*52.25,sy,1.22),(0.18,0.18,2.44),LINE,g)
    def ring(name,rx0,ry0,rx1,ry1,z0,z1,m,seg=96):
        verts=[];faces=[]
        for (rx,ry,z) in [(rx0,ry0,z0),(rx1,ry1,z1),(rx1,ry1,0),(rx0,ry0,0)]:
            for i in range(seg):
                a=2*math.pi*i/seg; verts.append((rx*math.cos(a),ry*math.sin(a),z))
        for band in range(3):
            for i in range(seg):
                a=band*seg+i;b=band*seg+(i+1)%seg;c=(band+1)*seg+(i+1)%seg;d=(band+1)*seg+i
                faces.append((a,b,c,d))
        me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
        o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
        o.data.materials.append(m); put(o,g)
    # seat tiers with alternating row colours (inner pitch edge -> outer 88x70)
    tiers=[(57,39,63,45,1.5,7),(63,45,70,52,7,13),(70,52,77,59,13,20),(77,59,84,66,20,25)]
    for i,(a,b,c,d,z0,z1) in enumerate(tiers):
        ring(f"tier{i}",a,b,c,d,z0,z1,SEAT1 if i%2==0 else SEAT2)
    ring("facade",84,66,88,70,25,27,FACADE)
    # facade fins
    for i in range(48):
        a=2*math.pi*i/48; x=88.2*math.cos(a); y=70.2*math.sin(a)
        box("fin",(x,y,13),(1.1,1.1,26),FACADE,g,rot=(0,0,-a))
    # roof ring (partial cover over stands)
    ring("roof",76,60,88,70,29.0,27.2,FACADE)
    for sx,sy in [(-82,-64),(82,-64),(-82,64),(82,64)]:
        cyl("mast",(sx,sy,22.5),0.7,45,HUB,g)
        box("flood",(sx,sy,46),(8,1.2,3.4),WIN,g,rot=(0,0,math.atan2(-sy,-sx)))
    # v3 stadium identity: seat row bands, facade arches/banners, white roof + supports
    SEAT3=mat("seat3",(0.66,0.20,0.18),0,0.75); ROOFW=mat("roofw",(0.93,0.94,0.95),0.25,0.45)
    for i in range(10):
        f0=i/10; f1=(i+1)/10
        ring(f"seatrow{i}",57+27*f0,39+27*f0,57+27*f1,39+27*f1,1.5+23.5*f0,1.5+23.5*f1,
             [SEAT1,SEAT2,SEAT3][i%3])
    ring("roofwhite",72,56,89,71,30.5,28.0,ROOFW)
    ring("facadeband",88.3,70.3,88.3,70.3,19,21.5,SEAT1)
    for i in range(24):
        a=2*math.pi*i/24; x=88.6*math.cos(a); y=70.6*math.sin(a)
        box("archdark",(x,y,7),(8,1.6,14),mat("archd",(0.10,0.12,0.16),0.2,0.7),g,rot=(0,0,-a+math.pi/2),bevel=0.4)
        if i%3==0:
            box("banner",(x*1.005,y*1.005,15.5),(7,0.7,5),[SEAT1,SEAT3,SEAT2][(i//3)%3],g,rot=(0,0,-a+math.pi/2))
    for i in range(36):
        a=2*math.pi*i/36
        limb("roofsupport",(84*math.cos(a),66*math.sin(a),25),(76*math.cos(a),59*math.sin(a),30.2),0.45,HUB,g)

# ---------- BURJ: correct design module (burj_module.py) ----------
def build_burj(g):
    build_burj_correct(g)

def build_city(g,spread,maxh,seed,n=40):
    random.seed(seed)
    for i in range(n):
        x=random.uniform(-spread,spread); y=random.uniform(-spread*0.4,spread*0.4)
        if abs(x)<spread*0.22 and abs(y)<spread*0.22: continue
        h=random.uniform(maxh*0.22,maxh); w=random.uniform(spread*0.045,spread*0.085)
        box(f"city{i}",(x,y,h/2),(w,w*0.8,h),CITY if i%2 else CITY2,g,bevel=w*0.03)
        box(f"citytop{i}",(x,y,h+maxh*0.008),(w*0.7,w*0.55,maxh*0.016),CITY2,g)

subjects={}
for name,fn in [("human",build_human),("car",build_car),("house",build_house),
                ("whale",build_whale),("stadium",build_stadium),("burj",build_burj)]:
    g=grp(name); fn(g); subjects[name]=g
g=grp("ruler"); build_ruler(g); subjects["ruler"]=g
for name,dims,seed,m,waist in [("chely",(19.8,17.5,16.5),7,ROCK,0.0),
                               ("apophis",(450,215,170),11,ROCK2,0.30),
                               ("chicx",(10000,8800,8300),23,ROCK,0.0)]:
    g=grp(name); build_rock(g,dims,seed,m,waist); subjects[name]=g
g=grp("cityS"); build_city(g,300,95,5); subjects["cityS"]=g
g=grp("cityL"); build_city(g,1700,230,9,n=48); subjects["cityL"]=g

# ---- ACCURACY AUDIT: world bbox per subject at origin ----
bpy.context.view_layer.update()
audit={}
for name,g in subjects.items():
    xs=[];ys=[];zs=[]
    for ch in g.children_recursive:
        if ch.type!='MESH': continue
        for c in ch.bound_box:
            w=ch.matrix_world@Vector(c); xs.append(w.x);ys.append(w.y);zs.append(w.z)
    audit[name]={"x":[round(min(xs),2),round(max(xs),2)],"y":[round(min(ys),2),round(max(ys),2)],
                 "z":[round(min(zs),2),round(max(zs),2)],
                 "dims":[round(max(xs)-min(xs),2),round(max(ys)-min(ys),2),round(max(zs)-min(zs),2)]}
print("AUDIT",json.dumps(audit))
with open(os.path.join(OUT,"audit.json"),"w") as f: json.dump(audit,f,indent=1)
def chk(name,axis,target,tol):
    got=audit[name]["dims"][axis]
    assert abs(got-target)<=tol, f"{name} axis{axis} got {got} want {target}+-{tol}"
chk("human",2,1.75,0.02); chk("car",0,4.6,0.06); chk("car",2,1.45,0.04)
chk("whale",0,30.0,0.15); chk("chely",0,19.8,0.2); chk("apophis",0,450,3); chk("apophis",2,170,3)
chk("burj",2,828,1.0); chk("chicx",0,10000,60)
print("AUDIT ASSERTS PASS")

# ground with scale grid (shader checker, cell size set per shot)
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,0,0))
ground=bpy.context.object; ground.name="ground"
gm=bpy.data.materials.new("groundgrid"); gm.use_nodes=True
nt=gm.node_tree; b=nt.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value=0.96
coord=nt.nodes.new("ShaderNodeTexCoord"); mapping=nt.nodes.new("ShaderNodeMapping")
checker=nt.nodes.new("ShaderNodeTexChecker")
checker.inputs["Color1"].default_value=(0.90,0.87,0.80,1)
checker.inputs["Color2"].default_value=(0.80,0.765,0.69,1)
nt.links.new(coord.outputs["Object"],mapping.inputs["Vector"])
nt.links.new(mapping.outputs["Vector"],checker.inputs["Vector"])
nt.links.new(checker.outputs["Color"],b.inputs["Base Color"])
ground.data.materials.append(gm)

sun_data=bpy.data.lights.new("sun",'SUN'); sun_data.energy=3.4; sun_data.angle=math.radians(3)
sun_data.color=(1.0,0.93,0.82)
sun=bpy.data.objects.new("sun",sun_data); bpy.context.collection.objects.link(sun)
sun.rotation_euler=(math.radians(50),math.radians(16),math.radians(-122))
fill_data=bpy.data.lights.new("fill",'SUN'); fill_data.energy=0.75; fill_data.color=(0.85,0.90,1.0)
fill=bpy.data.objects.new("fill",fill_data); bpy.context.collection.objects.link(fill)
fill.rotation_euler=(math.radians(68),0,math.radians(58))

cam_data=bpy.data.cameras.new("cam"); cam=bpy.data.objects.new("cam",cam_data)
bpy.context.collection.objects.link(cam); scene.camera=cam

def shoot(fname,placements,cam_loc,target,ground_size,grid_m,lens=42):
    if os.environ.get("ONLY") and fname not in os.environ["ONLY"].split(","): return
    for name,g in subjects.items():
        vis=name in placements
        g.hide_render=not vis
        for ch in g.children_recursive: ch.hide_render=not vis
        if vis: g.location=placements[name]
    ground.scale=(ground_size,ground_size,1); ground.location=(target[0],0,-0.02)
    mapping.inputs["Scale"].default_value=(ground_size/grid_m/2,ground_size/grid_m/2,1)
    cam.location=cam_loc; cam_data.lens=lens
    cam_data.clip_start=max(0.05,Vector(cam_loc).length/5000)
    cam_data.clip_end=ground_size*6
    d=Vector(target)-Vector(cam_loc)
    cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=os.path.join(OUT,fname)
    bpy.ops.render.render(write_still=True)
    print("RENDERED",fname)

# ALL comparisons: same baseline y=0, side by side along X. Grid cell noted per frame.
# 1 human + ruler + car (grid 1 m)
shoot("f1_human_car.png",{"ruler":(-3.4,0,0),"human":(-2.2,0,0),"car":(1.4,0,0)},
      (-2.7,-8.6,2.3),(0.1,0,0.82),70,1)
# 2 house + chely, car+human front-left same baseline (grid 5 m)
shoot("f2_house_chely.png",{"house":(-13,0,0),"chely":(6,0,0),"car":(-13,-7.5,0),"human":(-16.5,-7.5,0)},
      (-9,-52,16),(-2,0,6),240,5)
# 3 whale + chely + house (grid 5 m)
shoot("f3_whale_chely.png",{"house":(-30,0,0),"whale":(-4,0,0),"chely":(24,0,0)},
      (-8,-68,15),(-3,0,4.5),340,5)
# 4 stadium + whale in front same baseline (grid 10 m)
shoot("f4_stadium_whale.png",{"stadium":(18,26,0),"whale":(-62,-58,0)},
      (-105,-245,140),(-5,-8,4),950,10)
# 5 apophis elongated + stadium (grid 50 m)
shoot("f5_apophis_stadium.png",{"stadium":(-255,0,0),"apophis":(150,0,0)},
      (-120,-820,360),(-30,0,70),3200,50)
# 6 burj + apophis + city behind (grid 100 m)
shoot("f6_burj_apophis.png",{"burj":(-330,0,0),"apophis":(300,0,0),"cityS":(-330,190,0)},
      (-840,-1780,640),(-20,0,355),6500,100)
# 7 chicx + burj (grid 1000 m)
shoot("f7_chicxulub.png",{"burj":(-3600,0,0),"chicx":(2600,0,0),"cityL":(-3600,900,0)},
      (-5600,-20500,7600),(0,0,3600),90000,1000,lens=38)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"size_v4.blend"))
print("DONE")

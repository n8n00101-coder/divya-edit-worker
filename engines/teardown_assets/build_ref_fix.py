"""
REFERENCE-BLUEPRINT REBUILD: human + blue whale + car (Ajju 2026-12-29 23:09)
Maker method: ONE specific reference each, dimensions/blueprint proportions gathered
BEFORE modelling, detail checklist from reference, side-by-side + silhouette compare.
- CAR: Toyota Corolla sedan (E210) 5-seater. Dims 4630 x 1780 x 1435 mm,
  wheelbase 2700 mm (Toyota manual / spec listings). Ref photos ref/corolla_*.jpg
  (Wikimedia Commons, Corolla Altis GR Sport = same E210 sedan generation).
- WHALE: blue whale Balaenoptera musculus, 30.0 m total incl fluke.
  Head ~25% length, broad flat U rostrum, 55-68 throat pleats chin->navel,
  flippers ~12% length (3.6 m), dorsal ~0.3 m at 75% back, fluke span 7.6 m
  broad triangular + median notch (Aquarium of Pacific / ACS / Mammal Society).
- HUMAN: adult 1.75 m, 7.5 heads (head 0.233), ANSUR II medians scaled:
  shoulder breadth 0.51, shoulder h 1.44, elbow h 1.08, hip h 0.90,
  fingertip h 0.65, hand 0.19, foot 0.27.
Units = metres. Divya-made Blender own code. No paid/copied models.
"""
import bpy, math, os, sys, json
from mathutils import Vector

OUT = os.environ.get("TEARDOWN_OUT") or os.path.expanduser("~/workspace/skills3d-run-dec29/size-frames-v3/ref-fix")
args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
ITER=args[0] if args else "iter1"
ONLY=args[1] if len(args)>1 else ""
os.makedirs(os.path.join(OUT, ITER), exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16; scene.cycles.use_denoising = False
scene.cycles.device = 'CPU'; scene.cycles.max_bounces = 5
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'Standard'; scene.view_settings.exposure = -0.02
world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.90, 0.88, 0.82, 1); bg.inputs[1].default_value = 0.55

def mat(name, color, metal=0.0, rough=0.5, noise=0.0, nscale=5.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Alpha"].default_value = alpha
    if coat and "Coat Weight" in b.inputs: b.inputs["Coat Weight"].default_value = coat
    if noise > 0:
        tex = nt.nodes.new("ShaderNodeTexNoise"); tex.inputs["Scale"].default_value = nscale
        tex.inputs["Detail"].default_value = 6; tex.inputs["Roughness"].default_value = 0.75
        ramp = nt.nodes.new("ShaderNodeValToRGB"); c = color
        ramp.color_ramp.elements[0].color = (c[0]*0.5, c[1]*0.5, c[2]*0.5, 1)
        ramp.color_ramp.elements[1].color = (min(1,c[0]*1.5), min(1,c[1]*1.5), min(1,c[2]*1.5), 1)
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = noise
        bump.inputs["Distance"].default_value = 0.3
        coord = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(coord.outputs["Object"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    if alpha < 1: m.surface_render_method = 'DITHERED' if hasattr(m,'surface_render_method') else m.blend_method
    return m

# whale countershading + mottling shader
def whale_mat():
    m = bpy.data.materials.new("whale_skin"); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.34
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = (0.55,0.62,0.66,1)   # pale belly
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (0.10,0.19,0.30,1)   # blue-grey back
    tex = nt.nodes.new("ShaderNodeTexNoise"); tex.inputs["Scale"].default_value = 1.4
    tex.inputs["Detail"].default_value = 7; tex.inputs["Roughness"].default_value = 0.8
    mix = nt.nodes.new("ShaderNodeMixRGB"); mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 0.35
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.25; bump.inputs["Distance"].default_value = 0.2
    nt.links.new(coord.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(coord.outputs["Object"], tex.inputs["Vector"])
    nt.links.new(ramp.outputs["Color"], mix.inputs[1]); nt.links.new(tex.outputs["Color"], mix.inputs[2])
    nt.links.new(mix.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m

SKIN=mat("skin",(0.28,0.14,0.075),0,0.55,0.06,30)
SHIRT=mat("shirt",(0.015,0.06,0.13),0,0.8,0.12,25)
SHIRT2=mat("shirt2",(0.004,0.025,0.08),0,0.8)
JEANS=mat("jeans",(0.006,0.018,0.08),0,0.85,0.15,30)
HAIRM=mat("hair",(0.03,0.025,0.02),0,0.7,0.2,40)
WHITE=mat("white",(0.80,0.80,0.79),0,0.5); DARK=mat("dark",(0.02,0.02,0.025),0,0.6)
EYEW=mat("eyewhite",(0.97,0.96,0.94),0,0.25); IRIS=mat("iris",(0.10,0.05,0.02),0,0.2)
LIP=mat("lip",(0.25,0.08,0.06),0,0.5)
PAINT=mat("pearl_white",(0.60,0.62,0.64),0.25,0.18,0,5,1,1.0)
GLASS=mat("glass",(0.05,0.09,0.13),0.85,0.06)
BLACKTRIM=mat("blacktrim",(0.03,0.03,0.035),0.4,0.35)
CHROME=mat("chrome",(0.78,0.80,0.83),1.0,0.14)
TYRE=mat("tyre",(0.03,0.03,0.035),0,0.92,0.3,18)
RIM=mat("rim_black",(0.05,0.05,0.06),0.8,0.3)
HEADL=mat("headlight",(0.75,0.85,0.92),0.6,0.1)
TAILL=mat("taillight",(0.45,0.03,0.05),0.4,0.15)
RED=mat("red",(0.65,0.05,0.05),0,0.4)
WHALE=whale_mat(); WHALED=mat("whale_dark",(0.06,0.11,0.18),0,0.45,0.2,2)
PLEAT=mat("pleat",(0.05,0.09,0.14),0,0.55)
GROUNDM=mat("ground",(0.52,0.49,0.42),0,0.96,0.1,0.6)
WATERM=mat("water",(0.10,0.30,0.44),0.1,0.12,0.25,0.35)

GROUPS={}
def grp(name):
    e=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(e); GROUPS[name]=e; return e
def put(o,p): o.parent=p; return o

def ellipsoid(name,loc,scale,material,parent,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1,location=loc,rotation=rot,segments=48,ring_count=32)
    o=bpy.context.object; o.name=name; o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material); bpy.ops.object.shade_smooth(); return put(o,parent)

def rbox(name,loc,dims,material,parent,rot=(0,0,0),bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot)
    o=bpy.context.object; o.name=name; o.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(material)
    if bevel>0:
        mod=o.modifiers.new("bev",'BEVEL'); mod.width=min(bevel,min(dims)*0.45); mod.segments=4
        bpy.ops.object.shade_smooth()
    return put(o,parent)

def tube(name,a,b,r1,r2,material,parent,verts=28):
    a,b=Vector(a),Vector(b); d=b-a; mid=(a+b)/2
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r1,radius2=r2,depth=d.length,location=mid)
    o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'
    o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized())
    o.data.materials.append(material); bpy.ops.object.shade_smooth(); return put(o,parent)

def curve_tube(name,points,radius,material,parent):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=radius; cu.bevel_resolution=3
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(points)-1)
    for bp,p in zip(sp.bezier_points,points):
        bp.co=p; bp.handle_left_type='AUTO'; bp.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o)
    o.data.materials.append(material); return put(o,parent)

def loft_x(name,stations,material,parent,seg=40,flat_top=0.0,flat_bot=0.0,power=1.0):
    """stations: (x, cy, cz, halfwidth_y, rz_top, rz_bot). Superellipse rings."""
    verts=[]; faces=[]
    for (x,cy,cz,hw,rt,rb) in stations:
        for i in range(seg):
            t=2*math.pi*i/seg; c,s=math.cos(t),math.sin(t)
            yy=math.copysign(abs(c)**power,c)*hw
            if s>=0: zz=cz+ (s** (1-flat_top*0.55))*rt
            else: zz=cz- (abs(s)**(1-flat_bot*0.55))*rb
            verts.append((x,cy+yy,zz))
    n=len(stations)
    for j in range(n-1):
        for i in range(seg):
            k=(i+1)%seg
            faces.append((j*seg+i,(j+1)*seg+i,(j+1)*seg+k,j*seg+k))
    # caps
    c0=len(verts); verts.append((stations[0][0],stations[0][1],stations[0][2]))
    c1=len(verts); verts.append((stations[-1][0],stations[-1][1],stations[-1][2]))
    for i in range(seg):
        k=(i+1)%seg
        faces.append((c0,k,i)); faces.append((c1,(n-1)*seg+i,(n-1)*seg+k))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    for p in me.polygons: p.use_smooth=True
    return put(o,parent)

def flat_shape(name,outline,thickness,material,parent,plane='XY',offset=0.0,bevel=0.02):
    """outline 2D points extruded. plane XY: (x,y)->z thick; XZ:(x,z)->y; YZ:(y,z)->x"""
    n=len(outline); h=thickness/2
    def P(p,d):
        if plane=='XY': return (p[0],p[1],offset+d)
        if plane=='XZ': return (p[0],offset+d,p[1])
        return (offset+d,p[0],p[1])
    verts=[P(p,-h) for p in outline]+[P(p,h) for p in outline]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n; faces.append((i,j,j+n,i+n))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    if bevel>0:
        mod=o.modifiers.new("bev",'BEVEL'); mod.width=min(bevel,thickness*0.45); mod.segments=3
        sub=o.modifiers.new("sub",'SUBSURF'); sub.levels=1
    for p in me.polygons: p.use_smooth=True
    return put(o,parent)


def fin_mesh(name,outline3d,thickness,material,parent):
    n=len(outline3d); h=thickness/2
    verts=[(x,y,z-h) for x,y,z in outline3d]+[(x,y,z+h) for x,y,z in outline3d]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    for i in range(n):
        j=(i+1)%n; faces.append((i,j,j+n,i+n))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    mod=o.modifiers.new("bev",'BEVEL'); mod.width=thickness*0.4; mod.segments=3
    sub=o.modifiers.new("sub",'SUBSURF'); sub.levels=2
    for p in me.polygons: p.use_smooth=True
    return put(o,parent)

def ground(parent,size=40,z=0,material=GROUNDM):
    bpy.ops.mesh.primitive_plane_add(size=size,location=(0,0,z))
    o=bpy.context.object; o.name="ground"; o.data.materials.append(material); return put(o,parent)

def lights(parent,scale=1.0):
    bpy.ops.object.light_add(type='SUN',location=(6*scale,-6*scale,10*scale))
    s=bpy.context.object; s.data.energy=3.2; s.rotation_euler=(math.radians(48),math.radians(18),math.radians(35)); put(s,parent)
    bpy.ops.object.light_add(type='AREA',location=(-6*scale,-8*scale,6*scale))
    a=bpy.context.object; a.data.energy=350*scale*scale; a.data.size=6*scale
    a.rotation_euler=(math.radians(65),0,math.radians(-30)); put(a,parent)

def render(name,parent,cam_loc,target,res=(1100,760),ortho=None,lens=42):
    if ONLY and ONLY not in name: return
    for o in bpy.data.objects: o.hide_render = not (o==parent or o.parent==parent or (o.parent and o.parent.parent==parent))
    bpy.ops.object.camera_add(location=cam_loc)
    cam=bpy.context.object; cam.data.lens=lens
    d=Vector(target)-Vector(cam_loc)
    cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    if ortho: cam.data.type='ORTHO'; cam.data.ortho_scale=ortho
    scene.camera=cam; scene.render.resolution_x,scene.render.resolution_y=res
    scene.render.filepath=os.path.join(OUT,ITER,name+".png")
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam,do_unlink=True)
    print("RENDERED",name)

# ================= HUMAN 1.75 m =================
def build_human():
    g=grp("HUMAN"); ground(g,7); lights(g,0.6)
    # legs (jeans): hip h .90, knee .50, ankle .09; thigh/shin taper, calf bulge
    for s in (-1,1):
        hip=(s*0.095,0,0.92); knee=(s*0.105,-0.012,0.50); ank=(s*0.115,0.005,0.10)
        tube("thigh",hip,knee,0.088,0.062,JEANS,g)
        ellipsoid("thigh_muscle",(s*0.10,-0.02,0.74),(0.082,0.078,0.20),JEANS,g)
        ellipsoid("knee",knee,(0.058,0.055,0.062),JEANS,g)
        tube("shin",knee,ank,0.058,0.040,JEANS,g)
        ellipsoid("calf",(s*0.11,0.028,0.36),(0.052,0.055,0.13),JEANS,g)
        # jean cuff + shoe (foot 0.27) toe forward -Y
        tube("cuff",(s*0.115,0.005,0.16),(s*0.115,0.005,0.09),0.047,0.049,mat("cuff",(0.14,0.20,0.36),0,0.85),g)
        rbox("shoe",(s*0.118,-0.055,0.045),(0.105,0.27,0.085),WHITE,g,bevel=0.035)
        ellipsoid("toe_cap",(s*0.118,-0.175,0.042),(0.052,0.055,0.040),WHITE,g)
        rbox("sole",(s*0.118,-0.058,0.012),(0.11,0.285,0.026),RED,g,bevel=0.011)
        for i in range(3):
            rbox("lace",(s*0.118,-0.125+i*0.045,0.092),(0.062,0.016,0.012),RED,g,bevel=0.005)
        rbox("heel_tab",(s*0.118,0.085,0.075),(0.07,0.02,0.06),RED,g,bevel=0.008)
    # pelvis / belt / pockets / fly
    ellipsoid("pelvis",(0,0,0.96),(0.175,0.115,0.125),JEANS,g)
    rbox("belt",(0,0,1.055),(0.345,0.225,0.05),DARK,g,bevel=0.02)
    rbox("buckle",(0,-0.117,1.055),(0.065,0.014,0.038),CHROME,g,bevel=0.005)
    for s in (-1,1):
        rbox("jean_pocket",(s*0.112,-0.095,0.985),(0.085,0.014,0.10),mat("jp",(0.004,0.012,0.05),0,0.85),g,rot=(0,s*0.18,0),bevel=0.006)
    curve_tube("fly",[(0,-0.122,1.03),(0,-0.128,0.95),(0,-0.115,0.88)],0.004,SHIRT2,g)
    # torso shirt: loft_z via stations along X then rotate? use stacked ellipsoids + tube
    tube("torso",(0,0,1.02),(0,0,1.40),0.165,0.185,SHIRT,g)
    # scale torso elliptical
    for o in list(g.children):
        if o.name=="torso": o.scale=(1.14,0.70,1.0)
    # collar + placket + buttons + pocket
    tube("collar",(0,0,1.465),(0,0,1.50),0.068,0.062,SHIRT2,g)
    rbox("placket",(0,-0.128,1.30),(0.045,0.018,0.34),SHIRT2,g,bevel=0.007)
    for i in range(4): ellipsoid("button",(0,-0.140,1.43-i*0.095),(0.011,0.006,0.011),WHITE,g)
    rbox("chest_pocket",(-0.105,-0.112,1.345),(0.085,0.02,0.105),SHIRT2,g,bevel=0.009)
    # arms: shoulder h1.44, elbow1.08, wrist0.74, fingertip0.65
    for s in (-1,1):
        sh=(s*0.225,0,1.435); el=(s*0.285,-0.02,1.08); wr=(s*0.305,-0.045,0.76)
        ellipsoid("deltoid",sh,(0.058,0.055,0.068),SHIRT,g)
        tube("upper_arm_sleeve",sh,(s*0.272,-0.014,1.20),0.060,0.052,SHIRT,g)
        tube("sleeve_cuff",(s*0.272,-0.014,1.215),(s*0.278,-0.017,1.165),0.055,0.055,SHIRT2,g)
        tube("upper_arm_skin",(s*0.278,-0.017,1.17),el,0.048,0.044,SKIN,g)
        ellipsoid("elbow",el,(0.045,0.043,0.05),SKIN,g)
        tube("forearm",el,wr,0.046,0.034,SKIN,g)
        ellipsoid("forearm_muscle",(s*0.297,-0.035,0.95),(0.045,0.042,0.11),SKIN,g)
        # hand: palm + 4 fingers + thumb, fingertip ~0.65
        ellipsoid("palm",(s*0.31,-0.05,0.705),(0.042,0.020,0.062),SKIN,g)
        for f in range(4):
            fx=s*0.31+(f-1.5)*0.019; fl=0.062-abs(f-1.5)*0.008
            tube("finger",(fx,-0.052,0.655),(fx,-0.055,0.655-fl),0.0085,0.007,SKIN,g,verts=14)
        tube("thumb",(s*0.282,-0.058,0.72),(s*0.268,-0.072,0.665),0.010,0.008,SKIN,g,verts=14)
    # neck + head: head h 0.233, chin 1.517, crown 1.75
    tube("neck",(0,0,1.46),(0,-0.005,1.58),0.052,0.047,SKIN,g)
    ellipsoid("trapezius",(0,0.02,1.49),(0.12,0.065,0.045),SHIRT,g)
    ellipsoid("skull",(0,0.008,1.645),(0.079,0.092,0.105),SKIN,g)
    ellipsoid("face",(0,-0.038,1.612),(0.070,0.062,0.088),SKIN,g)
    ellipsoid("jaw",(0,-0.030,1.545),(0.058,0.055,0.045),SKIN,g)
    ellipsoid("chin",(0,-0.052,1.528),(0.024,0.020,0.016),SKIN,g)
    for s in (-1,1):
        ellipsoid("cheek",(s*0.046,-0.055,1.598),(0.024,0.020,0.028),SKIN,g)
        ellipsoid("ear",(s*0.080,-0.002,1.630),(0.013,0.022,0.032),SKIN,g)
        # eye: white, iris, pupil, highlight, upper lid line, brow
        ellipsoid("eye_white",(s*0.030,-0.086,1.655),(0.0135,0.007,0.0085),EYEW,g)
        ellipsoid("iris",(s*0.030,-0.092,1.655),(0.0062,0.003,0.0062),IRIS,g)
        ellipsoid("pupil",(s*0.030,-0.0945,1.655),(0.003,0.0016,0.003),DARK,g)
        curve_tube("brow",[(s*0.013,-0.096,1.682),(s*0.032,-0.100,1.688),(s*0.050,-0.092,1.680)],0.0045,HAIRM,g)
        curve_tube("lid",[(s*0.016,-0.097,1.664),(s*0.031,-0.100,1.667),(s*0.046,-0.095,1.663)],0.0022,DARK,g)
    # nose: bridge + tip + nostrils
    tube("nose_bridge",(0,-0.090,1.660),(0,-0.104,1.620),0.009,0.012,SKIN,g,verts=16)
    ellipsoid("nose_tip",(0,-0.110,1.608),(0.017,0.014,0.013),SKIN,g)
    for s in (-1,1): ellipsoid("nostril",(s*0.010,-0.104,1.596),(0.005,0.004,0.004),DARK,g)
    # mouth lips
    curve_tube("mouth",[(-0.026,-0.088,1.562),(0,-0.096,1.557),(0.026,-0.088,1.562)],0.004,LIP,g)
    ellipsoid("lower_lip",(0,-0.088,1.552),(0.017,0.008,0.006),LIP,g)
    # hair: cap swept back, fringe, sideburns (crown top = 1.75)
    ellipsoid("hair_cap",(0,0.028,1.680),(0.082,0.092,0.070),HAIRM,g)
    ellipsoid("hair_top",(0,0.005,1.712),(0.078,0.088,0.040),HAIRM,g)
    ellipsoid("fringe",(0.010,-0.058,1.705),(0.068,0.032,0.026),HAIRM,g,rot=(0.25,0,-0.12))
    for s in (-1,1):
        ellipsoid("hair_side",(s*0.076,0.018,1.660),(0.020,0.070,0.062),HAIRM,g)
        rbox("sideburn",(s*0.074,-0.038,1.615),(0.016,0.03,0.055),HAIRM,g,bevel=0.006)
    return g

# ================= BLUE WHALE 30 m =================
def build_whale():
    g=grp("WHALE")
    bpy.ops.mesh.primitive_plane_add(size=90,location=(0,0,-2.65))
    o=bpy.context.object; o.name="water"; o.data.materials.append(WATERM); put(o,g)
    lights(g,3.2)
    # stations x: snout +15 -> peduncle -12.8 (fluke to -15.0)
    st=[
      (15.0,0,0.52,0.36,0.25,0.33),(14.4,0,0.52,1.35,0.52,0.72),(13.4,0,0.48,1.95,0.72,1.05),
      (12.2,0,0.42,2.22,0.95,1.38),(10.6,0,0.35,2.34,1.22,1.72),(8.8,0,0.28,2.36,1.48,1.98),
      (6.8,0,0.22,2.30,1.66,2.12),(4.6,0,0.20,2.18,1.72,2.10),(2.2,0,0.22,2.02,1.68,1.98),
      (-0.4,0,0.28,1.84,1.58,1.80),(-3.0,0,0.38,1.62,1.44,1.58),(-5.6,0,0.52,1.36,1.26,1.34),
      (-8.0,0,0.70,1.05,1.02,1.06),(-10.2,0,0.92,0.72,0.78,0.78),(-11.8,0,1.10,0.44,0.58,0.56),
      (-12.8,0,1.22,0.26,0.42,0.40)]
    loft_x("whale_body",st,WHALE,g,seg=56,flat_top=0.55,flat_bot=0.15,power=0.82)
    ellipsoid("lower_jaw",(14.15,0,-0.22),(1.05,1.28,0.40),WHALE,g)
    # rostrum ridge + splashguard + twin blowholes (head top, x~11.9)
    curve_tube("rostrum_ridge",[(14.9,0,0.92),(13.6,0,1.22),(12.4,0,1.42),(11.95,0,1.52)],0.055,WHALED,g)
    ellipsoid("splashguard",(11.82,0,1.50),(0.34,0.30,0.13),WHALED,g)
    for s in (-1,1):
        rbox("blowhole",(11.80,s*0.11,1.60),(0.34,0.055,0.05),DARK,g,rot=(0,-0.15,s*0.18),bevel=0.02)
    # mouth line both sides: snout -> below eye (eye x~10.1), baleen shadow strip
    for s in (-1,1):
        pts=[(14.55,s*0.85,-0.10),(13.8,s*1.62,-0.28),(12.4,s*2.10,-0.42),(11.0,s*2.30,-0.48),(10.15,s*2.34,-0.42)]
        curve_tube("mouth_line",pts,0.030,DARK,g)
        pts2=[(x,y*0.985,z-0.14) for x,y,z in pts]
        curve_tube("baleen_strip",pts2,0.022,mat("baleen",(0.02,0.02,0.025),0,0.8),g)
        ellipsoid("eye",(10.05,s*2.30,-0.18),(0.11,0.07,0.11),DARK,g)
        ellipsoid("eye_glint",(10.10,s*2.36,-0.12),(0.03,0.02,0.03),WHITE,g)
        curve_tube("eye_crease",[(10.35,s*2.30,-0.05),(10.05,s*2.36,-0.02),(9.75,s*2.32,-0.08)],0.025,WHALED,g)
    # throat pleats: 21 longitudinal grooves chin -> navel (x 14.2 -> 1.5)
    for i in range(21):
        f=(i-10)/10.0  # -1..1 across throat
        pts=[]
        for (x,cy,cz,hw,rt,rb) in st:
            if 1.2 < x < 14.6:
                y=f*hw*0.82
                # belly surface z at that y (ellipse approx)
                zz=cz-rb*math.sqrt(max(0.05,1-(y/hw)**2))-0.045
                pts.append((x,y,zz))
        pts=sorted(pts,key=lambda p:-p[0])
        if len(pts)>2: curve_tube("pleat",pts,0.050,PLEAT,g)
    # pectoral flippers: length 3.6 (~12%), at x 6.6, tapered swept, pale tip
    for s in (-1,1):
        outline=[(7.7,s*1.80,-0.80),(7.0,s*3.05,-1.30),(5.95,s*4.30,-1.82),(4.55,s*5.02,-2.08),
                 (4.30,s*4.48,-2.00),(5.25,s*3.15,-1.52),(6.15,s*2.00,-1.15)]
        fin_mesh("pectoral_fin",outline,0.15,WHALED,g)
    # dorsal fin tiny 0.3 m at 75% back (x=-7.5), falcate
    flat_shape("dorsal_fin",[(-7.05,1.62),(-7.45,1.94),(-7.95,1.98),(-8.25,1.66),(-7.7,1.55)],
               0.10,WHALED,g,plane='XZ',offset=0,bevel=0.04)
    # tail stock keel ridges
    curve_tube("dorsal_keel",[(-8.6,0,1.78),(-10.6,0,1.78),(-12.6,0,1.66)],0.06,WHALED,g)
    curve_tube("ventral_keel",[(-8.6,0,-0.30),(-10.6,0,0.22),(-12.6,0,0.86)],0.06,WHALED,g)
    # fluke: span 7.6, broad triangular, median notch, trailing edge concave
    fluke=[(-12.55,0.0),(-13.15,1.15),(-13.95,2.55),(-14.75,3.80),(-15.0,3.55),
           (-14.55,2.15),(-14.35,0.95),(-14.62,0.0),(-14.35,-0.95),(-14.55,-2.15),
           (-15.0,-3.55),(-14.75,-3.80),(-13.95,-2.55),(-13.15,-1.15)]
    f=flat_shape("fluke",fluke,0.17,WHALED,g,plane='XY',offset=1.28,bevel=0.07)
    ellipsoid("fluke_centre",(-13.5,0,1.28),(0.85,0.55,0.13),WHALED,g)
    # mottled pale patches (flattened ellipsoids on flanks)
    import random; random.seed(7)
    for i in range(26):
        x=random.uniform(-9,11); s=random.choice([-1,1])
        # approx halfwidth
        hw=2.3-abs(x-6)*0.09
        ellipsoid("mottle",(x,s*hw*0.94,random.uniform(-0.6,1.1)),
                  (random.uniform(0.25,0.6),0.05,random.uniform(0.12,0.3)),
                  mat("mottle",(0.10,0.16,0.24),0,0.5),g)
    return g

# ================= TOYOTA COROLLA SEDAN E210 =================
def build_car():
    g=grp("CAR"); ground(g,16); lights(g,1.1)
    # lower body loft: length 4.63, width 1.78, beltline ~1.02, hood/trunk profile
    st=[
      (-2.315,0,0.60,0.74,0.30,0.40),(-2.26,0,0.58,0.845,0.40,0.43),(-2.05,0,0.57,0.88,0.45,0.44),
      (-1.65,0,0.56,0.89,0.46,0.44),(-1.10,0,0.555,0.89,0.465,0.435),(-0.40,0,0.555,0.89,0.465,0.435),
      (0.35,0,0.555,0.89,0.46,0.435),(0.90,0,0.55,0.888,0.44,0.43),(1.35,0,0.54,0.882,0.40,0.42),
      (1.80,0,0.525,0.868,0.345,0.405),(2.12,0,0.50,0.835,0.27,0.38),(2.315,0,0.47,0.74,0.19,0.33)]
    loft_x("car_body",st,PAINT,g,seg=48,flat_top=0.65,flat_bot=0.75,power=1.05)
    # cabin glasshouse: windshield rake, roof 1.435, fastback rear glass
    cab=[
      (-1.52,0,0.98,0.58,0.09,0.10),(-1.28,0,1.07,0.71,0.21,0.10),(-0.92,0,1.13,0.76,0.285,0.11),
      (-0.45,0,1.15,0.775,0.29,0.11),(0.02,0,1.15,0.775,0.29,0.11),(0.36,0,1.12,0.75,0.26,0.11),
      (0.68,0,1.05,0.70,0.17,0.10),(0.98,0,0.98,0.60,0.06,0.09)]
    loft_x("glasshouse",cab,GLASS,g,seg=44,flat_top=0.7,flat_bot=0.6,power=0.95)
    # roof panel (paint) + shark fin antenna
    roof=[(-0.92,0,1.395,0.52,0.035,0.02),(-0.45,0,1.41,0.58,0.035,0.02),
          (0.02,0,1.41,0.58,0.035,0.02),(0.38,0,1.39,0.52,0.035,0.02)]
    loft_x("roof",roof,PAINT,g,seg=36,flat_top=0.85,flat_bot=0.5,power=0.8)
    flat_shape("shark_fin",[(-0.92,1.42),(-0.82,1.50),(-0.70,1.425)],0.032,BLACKTRIM,g,plane='XZ',bevel=0.012)
    # pillars A/B/C + window chrome trim + door seams + handles + character line
    for s in (-1,1):
        y=s*0.775
        tube("A_pillar",(0.90,s*0.58,1.02),(0.48,s*0.62,1.34),0.014,0.013,BLACKTRIM,g,verts=12)
        tube("B_pillar",(-0.12,y,1.02),(-0.14,y,1.41),0.030,0.030,BLACKTRIM,g,verts=16)
        tube("C_pillar",(-0.86,s*0.64,1.34),(-1.30,s*0.66,1.06),0.030,0.026,PAINT,g,verts=12)
        curve_tube("window_trim",[(0.93,s*0.68,1.0),(0.35,s*0.78,1.03),(-0.45,s*0.79,1.03),(-1.30,s*0.70,1.04)],0.010,CHROME,g)
        curve_tube("character_line",[(2.05,s*0.855,0.78),(1.2,s*0.888,0.84),(0.2,s*0.888,0.87),(-1.0,s*0.888,0.90),(-2.05,s*0.868,0.92)],0.006,mat("charline",(0.35,0.36,0.38),0.6,0.3),g)
        for dx in (0.62,-0.48):
            rbox("door_handle",(dx,s*0.895,0.945),(0.17,0.025,0.032),BLACKTRIM,g,bevel=0.012)
        for dx in (0.88,-0.18,-1.22):
            curve_tube("door_seam",[(dx,s*0.885,1.0),(dx+0.02,s*0.888,0.62),(dx+0.05,s*0.855,0.28)],0.004,mat("seam",(0.08,0.08,0.09),0,0.6),g)
        rbox("side_skirt",(0,s*0.81,0.155),(2.0,0.05,0.075),BLACKTRIM,g,bevel=0.028)
        # mirrors: stem, housing, glass, indicator
        tube("mirror_stem",(0.92,s*0.82,1.02),(0.95,s*0.93,1.06),0.020,0.018,BLACKTRIM,g,verts=14)
        rbox("mirror",(0.93,s*0.985,1.075),(0.20,0.09,0.115),PAINT,g,bevel=0.035)
        rbox("mirror_glass",(0.865,s*0.99,1.075),(0.02,0.075,0.095),GLASS,g,bevel=0.008)
        rbox("mirror_indicator",(1.035,s*0.985,1.05),(0.015,0.07,0.02),HEADL,g,bevel=0.006)
    # wheel arches + wheels: wheelbase 2.70, tyre dia 0.632, width 0.205
    for wx in (1.35,-1.35):
        for s in (-1,1):
            # arch dark inner + lip
            arc=[(wx+0.375*math.cos(a),s*0.885,0.335+0.375*math.sin(a)) for a in [i*math.pi/14 for i in range(15)]]
            curve_tube("arch_lip",arc,0.020,PAINT,g)
            bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=0.36,depth=0.05,
                location=(wx,s*0.74,0.335),rotation=(math.radians(90),0,0))
            o=bpy.context.object; o.name="arch_dark"; o.data.materials.append(DARK); put(o,g)
            # tyre + rim + brake + spokes
            bpy.ops.mesh.primitive_torus_add(major_radius=0.238,minor_radius=0.082,
                major_segments=48,minor_segments=20,location=(wx,s*0.80,0.316),rotation=(math.radians(90),0,0))
            o=bpy.context.object; o.name="tyre"; o.data.materials.append(TYRE); bpy.ops.object.shade_smooth(); put(o,g)
            bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=0.225,depth=0.17,
                location=(wx,s*0.80,0.316),rotation=(math.radians(90),0,0))
            o=bpy.context.object; o.name="rim_barrel"; o.data.materials.append(RIM); put(o,g)
            bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=0.145,depth=0.03,
                location=(wx,s*0.875,0.316),rotation=(math.radians(90),0,0))
            o=bpy.context.object; o.name="brake_disc"; o.data.materials.append(CHROME); put(o,g)
            for k in range(10):
                a=k*math.pi/5
                rbox("spoke",(wx+math.cos(a)*0.115,s*0.892,0.316+math.sin(a)*0.115),
                     (0.20,0.028,0.045),RIM,g,rot=(0,-a,0),bevel=0.010)
            bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=0.055,depth=0.04,
                location=(wx,s*0.895,0.316),rotation=(math.radians(90),0,0))
            o=bpy.context.object; o.name="hub"; o.data.materials.append(RIM); put(o,g)
            ellipsoid("hub_emblem",(wx,s*0.918,0.316),(0.028,0.008,0.028),CHROME,g)
    # front face: black grille, chrome bar, emblem, LED headlights, intake, plate
    rbox("grille",(2.29,0,0.50),(0.09,1.16,0.27),BLACKTRIM,g,rot=(0,0.10,0),bevel=0.04)
    for i in range(4):
        rbox("grille_slat",(2.345,0,0.42+i*0.075),(0.02,1.14-i*0.06,0.018),mat("slat",(0.16,0.16,0.18),0.6,0.35),g,bevel=0.007)
    rbox("chrome_bar",(2.33,0,0.735),(0.05,1.30,0.045),CHROME,g,bevel=0.018)
    ellipsoid("emblem",(2.365,0,0.735),(0.018,0.075,0.052),CHROME,g)
    ellipsoid("emblem_inner",(2.378,0,0.735),(0.010,0.050,0.034),BLACKTRIM,g)
    rbox("front_plate",(2.36,0,0.40),(0.025,0.44,0.115),WHITE,g,bevel=0.008)
    for s in (-1,1):
        # swept LED headlight wedge wrapping corner
        rbox("headlight",(2.21,s*0.54,0.695),(0.26,0.28,0.08),HEADL,g,rot=(0,0.20,s*-0.30),bevel=0.032)
        rbox("led_drl",(2.33,s*0.50,0.735),(0.03,0.34,0.018),WHITE,g,rot=(0,0.15,s*-0.25),bevel=0.007)
        ellipsoid("projector",(2.30,s*0.52,0.72),(0.05,0.075,0.05),GLASS,g)
        rbox("fog_housing",(2.27,s*0.66,0.34),(0.09,0.34,0.20),BLACKTRIM,g,rot=(0,0.08,s*0.15),bevel=0.04)
        ellipsoid("fog_lamp",(2.325,s*0.66,0.36),(0.025,0.06,0.045),HEADL,g)
    rbox("lower_intake",(2.30,0,0.24),(0.08,1.05,0.13),DARK,g,bevel=0.04)
    # hood creases + wipers
    for s in (-1,1):
        tube("wiper",(0.97,s*0.08,0.975),(0.92,s*0.50,0.985),0.009,0.007,DARK,g,verts=10)
    # rear: ducktail lip, full-width dark light bar, taillights, plate, diffuser, exhaust, reflectors
    rbox("ducktail",(-2.26,0,0.995),(0.20,1.30,0.04),PAINT,g,rot=(0,-0.13,0),bevel=0.018)
    rbox("rear_light_bar",(-2.315,0,0.86),(0.055,1.46,0.10),BLACKTRIM,g,bevel=0.04)
    for s in (-1,1):
        ellipsoid("taillight",(-2.30,s*0.55,0.86),(0.07,0.30,0.055),TAILL,g,rot=(0,0,s*0.10))
        rbox("rear_reflector",(-2.32,s*0.62,0.36),(0.03,0.30,0.035),RED,g,bevel=0.012)
    ellipsoid("rear_emblem",(-2.35,0,0.97),(0.015,0.06,0.042),CHROME,g)
    rbox("rear_plate",(-2.345,0,0.68),(0.025,0.46,0.12),WHITE,g,bevel=0.008)
    rbox("diffuser",(-2.28,0,0.20),(0.14,1.30,0.16),BLACKTRIM,g,bevel=0.05)
    for i in range(5):
        rbox("diffuser_fin",(-2.34,-0.4+i*0.2,0.17),(0.10,0.025,0.13),DARK,g,bevel=0.008)
    tube("exhaust",(-2.20,0.52,0.16),(-2.38,0.52,0.16),0.042,0.046,CHROME,g,verts=20)
    ellipsoid("fuel_flap",(-1.78,-0.878,0.88),(0.075,0.006,0.075),mat("flap",(0.50,0.52,0.54),0.3,0.25),g)
    # interior hint through glass: seats + headrests + steering (5-seater)
    SEAT=mat("seat",(0.10,0.10,0.12),0,0.85)
    for sx,sy in [(0.25,-0.38),(0.25,0.38),(-0.75,-0.38),(-0.75,0.0),(-0.75,0.38)]:
        rbox("seat_base",(sx,sy,0.72),(0.48,0.50,0.14),SEAT,g,bevel=0.05)
        rbox("seat_back",(sx-0.24,sy,0.98),(0.13,0.50,0.55),SEAT,g,rot=(0,0.16,0),bevel=0.05)
        rbox("headrest",(sx-0.33,sy,1.32),(0.10,0.24,0.15),SEAT,g,bevel=0.04)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.185,minor_radius=0.022,major_segments=36,minor_segments=10,
        location=(0.72,-0.38,0.98),rotation=(0,math.radians(68),0))
    o=bpy.context.object; o.name="steering"; o.data.materials.append(DARK); put(o,g)
    rbox("dashboard",(0.72,0,0.90),(0.30,1.18,0.14),DARK,g,bevel=0.05)
    return g

human=build_human(); whale=build_whale(); car=build_car()

# bbox audit
def bbox(g):
    pts=[]
    for o in g.children:
        if o.type=='MESH' and o.name not in ("ground","water"):
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn=[min(p[i] for p in pts) for i in range(3)]; mx=[max(p[i] for p in pts) for i in range(3)]
    return [round(mx[i]-mn[i],3) for i in range(3)], [round(v,3) for v in mn], [round(v,3) for v in mx]
audit={n:bbox(g) for n,g in [("human",human),("whale",whale),("car",car)]}
print("AUDIT",json.dumps(audit))
with open(os.path.join(OUT,ITER,"audit.json"),"w") as f: json.dump(audit,f,indent=1)

# renders: hero + side silhouette + extra view each
render("human_hero",human,(1.65,-2.55,1.35),(0,0,0.90),(760,980),lens=50)
render("human_side",human,(4.2,0,0.95),(0,0,0.9),(620,980),ortho=2.05)
render("human_face",human,(0.42,-0.85,1.66),(0,-0.02,1.62),(760,760),lens=55)
render("car_hero",car,(5.2,-5.0,1.9),(0,0,0.60),(1180,760),lens=45)
render("car_side",car,(0,-11,0.75),(0,0,0.72),(1280,560),ortho=5.5)
render("car_rear",car,(-5.8,-4.6,2.0),(-0.3,0,0.65),(1180,760),lens=45)
render("whale_hero",whale,(19,-33,10.5),(-0.5,0,0.0),(1280,720),lens=42)
render("whale_side",whale,(0,-42,0.4),(0,0,0.2),(1400,560),ortho=33)
render("whale_head",whale,(20,-14,4.2),(11.0,0,0.0),(1100,720),lens=45)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"ref_fix.blend"))
print("DONE",ITER)

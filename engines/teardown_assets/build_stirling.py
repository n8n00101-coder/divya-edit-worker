import bpy, math, os
from mathutils import Vector
OUT=os.environ.get("OUT",os.path.expanduser("~/workspace/julie-stirling-jan01"))
FPS=24; END=288
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=END; sc.render.fps=FPS
sc.render.resolution_x=1920; sc.render.resolution_y=1080; sc.render.resolution_percentage=100
try: sc.render.engine='BLENDER_EEVEE_NEXT'
except: sc.render.engine='BLENDER_EEVEE'
try:
 sc.eevee.taa_render_samples=64; sc.eevee.use_bloom=True; sc.eevee.use_ssr=True; sc.eevee.use_shadow=True
except Exception as e: print(e)
sc.view_settings.view_transform='Standard'; sc.view_settings.look='Medium High Contrast'
world=bpy.data.worlds.new("W"); sc.world=world; world.use_nodes=True
world.node_tree.nodes["Background"].inputs[0].default_value=(0.82,0.84,0.86,1); world.node_tree.nodes["Background"].inputs[1].default_value=0.55

def mat(n,c,met=0,rough=.45,alpha=1,emit=None):
 m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]
 b.inputs["Base Color"].default_value=(*c,1); b.inputs["Metallic"].default_value=met; b.inputs["Roughness"].default_value=rough
 if alpha<1:
  b.inputs["Alpha"].default_value=alpha; m.blend_method='BLEND'; m.show_transparent_back=False
 if emit:
  try:
   b.inputs["Emission Color"].default_value=(*emit,1); b.inputs["Emission Strength"].default_value=3
  except: pass
 return m
M={
 'wood':mat('wood',(0.32,0.16,0.07),0,.65),'dark':mat('dark',(0.05,0.055,0.06),.6,.4),
 'steel':mat('steel',(0.62,0.66,0.70),1,.28),'brass':mat('brass',(0.72,0.45,0.13),1,.3),
 'copper':mat('copper',(0.65,0.25,0.10),1,.32),'red':mat('red',(0.72,0.08,0.05),.2,.38),
 'blue':mat('blue',(0.05,0.25,0.65),.2,.38),'teal':mat('teal',(0.02,0.42,0.45),.35,.35),
 'foam':mat('foam',(0.92,0.88,0.78),0,.9),'glass':mat('glass',(0.55,0.78,0.88),0,.08,.22),
 'flame':mat('flame',(1,.32,.02),0,.2,.75,(1,.25,0)),'flame2':mat('flame2',(1,.75,.1),0,.2,.85,(1,.6,0)),
 'floor':mat('floor',(0.72,0.70,0.66),0,.85),'white':mat('white',(0.95,0.95,0.93),0,.5),
 'hot':mat('hot',(1,.15,.02),0,.3,1,(1,.1,0)),'cold':mat('cold',(.05,.35,1),0,.3,1,(0,.2,1)),
}
def finish(o,m=None,bevel=0.008):
 if m:o.data.materials.append(m)
 if bevel:
  mod=o.modifiers.new("bev",'BEVEL'); mod.width=bevel; mod.segments=2
 return o
def cube(n,loc,scale,m,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cube_add(location=loc,rotation=rot); o=bpy.context.object; o.name=n; o.dimensions=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return finish(o,m)
def cyl(n,loc,r,d,m,rot=(0,0,0),verts=48):
 bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=d,location=loc,rotation=rot); o=bpy.context.object;o.name=n;return finish(o,m,0.004)
def torus(n,loc,R,r,m,rot=(0,0,0)):
 bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=64,minor_segments=16,location=loc,rotation=rot);o=bpy.context.object;o.name=n;return finish(o,m,0)
def cone(n,loc,r1,r2,d,m,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cone_add(vertices=48,radius1=r1,radius2=r2,depth=d,location=loc,rotation=rot);o=bpy.context.object;o.name=n;return finish(o,m,0.003)
def sphere(n,loc,s,m):
 bpy.ops.mesh.primitive_uv_sphere_add(radius=1,location=loc);o=bpy.context.object;o.name=n;o.scale=s;return finish(o,m,0)
def rod_between(n,a,b,r,m):
 a=Vector(a);b=Vector(b);d=b-a;o=cyl(n,(a+b)/2,r,d.length,m,verts=24)
 o.rotation_mode='QUATERNION';o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized());return o
def text(n,body,loc,size=.11,m=None):
 bpy.ops.object.text_add(location=loc);o=bpy.context.object;o.name=n;o.data.body=body;o.data.size=size;o.data.align_x='CENTER';o.data.extrude=.004; o.rotation_euler=(1.5708,0,0)
 if m:o.data.materials.append(m)
 return o

# floor/base
cube('floor',(0,0,-.08),(14,10,.16),M['floor'])
cube('wood base',(0,0,.12),(3.6,2.0,.24),M['wood'])
for x in (-1.55,1.55):
 for y in (-.8,.8): cyl('rubber foot',(x,y,.01),.11,.08,M['dark'])
# burner left under hot plate? beta cylinder center-left
CX=-.75
cyl('fuel tank',(CX,0,.38),.34,.28,M['brass'])
cyl('burner neck',(CX,0,.58),.16,.16,M['dark'])
cyl('wick',(CX,0,.69),.09,.08,M['dark'])
flame=cone('flame outer',(CX,0,.98),.20,.015,.58,M['flame'])
flame2=cone('flame inner',(CX,0,.92),.11,.01,.42,M['flame2'])
# supports + plates
for x in (CX-.62,CX+.62): cyl('support column',(x,-.45,.75),.045,1.05,M['steel'])
hot=cyl('hot plate',(CX,0,1.30),.78,.13,M['copper'])
for i in range(12):
 a=i*math.pi/6; cube('hot fin',(CX+math.cos(a)*.68,math.sin(a)*.68,1.20),(.16,.035,.12),M['copper'],(0,0,a))
glass=cyl('glass cylinder',(CX,0,1.82),.68,.92,M['glass'],verts=64)
cold=cyl('cold plate',(CX,0,2.34),.78,.13,M['steel'])
for i in range(16):
 a=i*math.pi/8; cube('cold fin',(CX+math.cos(a)*.70,math.sin(a)*.70,2.47),(.18,.03,.16),M['steel'],(0,0,a))
# displacer + rod (animated)
disp=cyl('displacer foam',(CX,0,1.82),.58,.34,M['foam'],verts=64)
disp_top=cyl('displacer cap',(CX,0,2.01),.60,.045,M['teal'],verts=64)
drod=cyl('displacer rod',(CX,0,2.55),.035,.85,M['steel'])
# power cylinder on cold plate center-right offset
PX=CX+.28
pcyl=cyl('power cylinder',(PX,0,2.62),.24,.48,M['teal'],verts=48)
ppist=cyl('power piston',(PX,0,2.78),.20,.16,M['brass'],verts=48)
prod=cyl('power rod',(PX,0,3.05),.032,.48,M['steel'])
# flywheel right, plane XZ (axis Y)
FX=1.05; FZ=2.45
fly=[]
rim=torus('flywheel rim',(FX,0,FZ),.82,.075,M['red'],(math.pi/2,0,0));fly.append(rim)
hub=cyl('flywheel hub',(FX,0,FZ),.16,.20,M['dark'],(math.pi/2,0,0));fly.append(hub)
spokes=[]
for i in range(6):
 a=i*math.pi/3; s=cube('spoke',(FX+math.cos(a)*.42,0,FZ+math.sin(a)*.42),(.78,.07,.09),M['red'],(0,-a,0));spokes.append(s);fly.append(s)
# supports bearing
for y in (-.28,.28):
 cube('bearing support',(FX,y,1.25),(.16,.10,2.0),M['dark'])
 cyl('bearing',(FX,y,FZ),.13,.09,M['brass'],(math.pi/2,0,0))
axle=cyl('axle',(FX,0,FZ),.055,.75,M['steel'],(math.pi/2,0,0))
crank=cyl('crank disc',(FX,-.42,FZ),.30,.07,M['brass'],(math.pi/2,0,0))
pin1=sphere('crank pin power',(FX+.18,-.50,FZ),(.055,.055,.055),M['dark'])
pin2=sphere('crank pin displacer',(FX,-.50,FZ+.18),(.055,.055,.055),M['dark'])
# rods dynamic rebuilt? use cylinders scaled/oriented per frame via keyframe loc/rot/scale
rod_p=cyl('connecting rod power',(0,0,0),.032,1,M['steel'],verts=20)
rod_d=cyl('connecting rod displacer',(0,0,0),.028,1,M['steel'],verts=20)
# bolts
for x in (-1.6,-.2,1.6):
 for y in (-.85,.85): cyl('base bolt',(x,y,.27),.045,.05,M['steel'],verts=6)
# arrows flow
arrows=[]
for i in range(5):
 a=i*2*math.pi/5; x=CX+math.cos(a)*.42; y=math.sin(a)*.42
 ar=cone('hot arrow',(x,y,1.55),.07,.01,.24,M['hot']); arrows.append(('hot',ar,x,y))
 ar2=cone('cold arrow',(x,y,2.12),.07,.01,.24,M['cold'],(math.pi,0,0)); arrows.append(('cold',ar2,x,y))
# labels
labels=[]
for body,loc in [('HOT PLATE',(CX-1.05,-.2,1.30)),('DISPLACER',(CX-1.15,-.2,1.88)),('COLD PLATE',(CX-1.05,-.2,2.42)),('POWER PISTON',(PX+.75,-.2,2.75)),('FLYWHEEL',(FX+.95,-.2,3.15)),('BURNER',(CX-1.0,-.2,.55))]:
 labels.append(text('label',body,loc,.105,M['dark']))
# lights
def light(n,loc,e,size=4):
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=n;o.data.energy=e;o.data.shape='DISK';o.data.size=size
 o.rotation_euler=(Vector((0,0,1.6))-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
light('key',(4,-5,7),900,5);light('fill',(-5,-3,5),450,4);light('rim',(0,5,6),650,4)
bpy.ops.object.camera_add();cam=bpy.context.object;sc.camera=cam;cam.data.lens=42;cam.data.clip_end=100

def set_rod(o,a,b):
 a=Vector(a);b=Vector(b);d=b-a;o.location=(a+b)/2;o.scale=(1,1,d.length)
 o.rotation_mode='QUATERNION';o.rotation_quaternion=Vector((0,0,1)).rotation_difference(d.normalized())
def smooth(a,b,x):
 x=max(0,min(1,x));x=x*x*(3-2*x);return a+(b-a)*x
def explode_amt(f):
 if f<145:return 0
 if f<180:return smooth(0,1,(f-145)/35)
 if f<225:return 1
 if f<255:return smooth(1,0,(f-225)/30)
 return 0

base_loc={o.name:o.location.copy() for o in bpy.data.objects}
for f in range(1,END+1):
 sc.frame_set(f); t=(f-1)/FPS; th=t*2*math.pi*0.85  # flywheel rev
 ex=explode_amt(f)
 # piston motions 90deg phase
 dz=math.sin(th)*.20; pz=math.cos(th)*.11
 disp.location=(CX,0,1.82+dz+ex*.0); disp_top.location=(CX,0,2.01+dz)
 drod.location=(CX,0,2.55+dz+ex*.55)
 ppist.location=(PX,0,2.78+pz+ex*.65); prod.location=(PX,0,3.05+pz+ex*.65)
 pcyl.location=(PX,0,2.62+ex*.35)
 cold.location=(CX,0,2.34+ex*.95); glass.location=(CX,0,1.82+ex*.0)
 hot.location=(CX,0,1.30-ex*.35)
 flame.scale=(1+0.08*math.sin(t*13),1+0.08*math.cos(t*11),1+0.12*math.sin(t*9))
 flame2.scale=flame.scale
 # flywheel rotate around Y: rim/spokes positions rotate in XZ
 for s in spokes:
  i=spokes.index(s); a=i*math.pi/3-th
  s.location=(FX+math.cos(a)*.42+ex*.75,0,FZ+math.sin(a)*.42); s.rotation_euler=(0,-a,0)
 rim.location=(FX+ex*.75,0,FZ); hub.location=(FX+ex*.75,0,FZ); axle.location=(FX+ex*.75,0,FZ); crank.location=(FX+ex*.75,-.42,FZ)
 # crank pins: power cos, displacer sin (90deg)
 p_pin=(FX+ex*.75+math.cos(th)*.18,-.50,FZ+math.sin(th)*.18)
 d_pin=(FX+ex*.75+math.cos(th+math.pi/2)*.18,-.50,FZ+math.sin(th+math.pi/2)*.18)
 pin1.location=p_pin; pin2.location=d_pin
 set_rod(rod_p,(PX,-.18,3.22+pz+ex*.65),p_pin)
 set_rod(rod_d,(CX,-.18,2.92+dz+ex*.55),d_pin)
 # arrows flow only last phase visible scale
 vis=1 if f>225 else 0.001
 for kind,ar,x,y in arrows:
  off=((t*.55)%0.55)
  ar.location=(x,y,(1.48+off) if kind=='hot' else (2.18-off)); ar.scale=(vis,vis,vis)
 # labels face camera later approx rotation y? keep front
 # camera formula: hero orbit -> cutaway close -> exploded orbit -> flow wide
 if f<=72:
  u=(f-1)/71; ang=math.radians(-38+78*u); rad=8.6-1.2*u; h=3.4+0.7*u; target=Vector((0,0,1.75))
 elif f<=144:
  u=(f-73)/71; ang=math.radians(40-55*u); rad=5.6-0.7*math.sin(u*math.pi); h=2.6+0.5*u; target=Vector((CX+.2,0,1.95))
 elif f<=216:
  u=(f-145)/71; ang=math.radians(-15+95*u); rad=8.2; h=3.8; target=Vector((0,0,2.0))
 else:
  u=(f-217)/71; ang=math.radians(80-118*u); rad=8.8-0.8*u; h=3.6+0.6*math.sin(u*math.pi); target=Vector((0,0,1.8))
 cam.location=(target.x+math.sin(ang)*rad,target.y-math.cos(ang)*rad,h)
 cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
 for o in [disp,disp_top,drod,ppist,prod,pcyl,cold,glass,hot,flame,flame2,rim,hub,axle,crank,pin1,pin2,rod_p,rod_d,cam]+spokes+[a[1] for a in arrows]:
  o.keyframe_insert("location",frame=f); o.keyframe_insert("rotation_euler",frame=f)
  if o in (flame,flame2,rod_p,rod_d) or o in [a[1] for a in arrows]: o.keyframe_insert("scale",frame=f)
 # rod quaternion key
 rod_p.keyframe_insert("rotation_quaternion",frame=f);rod_d.keyframe_insert("rotation_quaternion",frame=f)

os.makedirs(OUT,exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"stirling.blend"))
# stills QC (JULIE_SKIP_STILLS=1: GH chunk render is the QC, blend-only build)
if not os.environ.get("JULIE_SKIP_STILLS"):
 for fr,name in [(36,'qc_hero.png'),(108,'qc_cutaway.png'),(190,'qc_exploded.png'),(260,'qc_flow.png')]:
  sc.frame_set(fr); sc.render.filepath=os.path.join(OUT,name); bpy.ops.render.render(write_still=True)
print("STIRLING_BUILD_OK",END)
if os.environ.get("RENDER_ANIM"):
 import time; s=time.time(); os.makedirs(os.path.join(OUT,"frames"),exist_ok=True)
 sc.render.filepath=os.path.join(OUT,"frames","f")
 sc.render.image_settings.file_format='PNG'
 bpy.ops.render.render(animation=True)
 print("ANIM_SECS",round(time.time()-s,1),flush=True)

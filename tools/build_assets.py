"""Generate lightweight educational 3D assets for AR Aquarium from simple geometry.
Run with Python 3 + trimesh + numpy + Pillow + reportlab + msgpack.
"""
from pathlib import Path
import numpy as np, trimesh, math, random, zipfile, msgpack
from PIL import Image
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor, white
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parent.parent
MOD = ROOT / 'models'
MARK = ROOT / 'marker'
MOD.mkdir(exist_ok=True); MARK.mkdir(exist_ok=True)


def mesh_color(mesh, color):
    mesh.visual.face_colors = (*color[:3], color[3] if len(color)>3 else 255)
    return mesh


def ellipsoid(center, radii, color, subdivisions=2):
    o = trimesh.creation.icosphere(subdivisions=subdivisions)
    o.apply_scale(radii)
    o.apply_translation(center)
    return mesh_color(o, color)


def cylinder_between(p1, p2, radius, color, sections=8):
    a = np.array(p1); b=np.array(p2)
    v = b-a
    m=trimesh.creation.cylinder(radius=radius, height=np.linalg.norm(v), sections=sections)
    q=trimesh.geometry.align_vectors([0,0,1],v)
    if q is not None: m.apply_transform(q)
    m.apply_translation((a+b)/2)
    return mesh_color(m,color)


def fin_polygon(yz_points, xwidth, color, x0=0):
    """Thin double sided solid fin drawn on its fish side-plane."""
    n=len(yz_points)
    verts = [[x0-xwidth/2, y,z] for y,z in yz_points]+[[x0+xwidth/2,y,z] for y,z in yz_points]
    faces=[]
    for i in range(1,n-1):
        faces.append([0,i,i+1]); faces.append([n,n+i+1,n+i])
    for i in range(n):
        j=(i+1)%n
        faces.extend([[i,j,n+j],[i,n+j,n+i]])
    m=trimesh.Trimesh(vertices=verts, faces=faces,process=False)
    return mesh_color(m,color)


def build_fish(species, outfile):
    scene=trimesh.Scene()
    # direction: snout is -Z and tail is +Z
    if species=='clown':
        body_color=(246,108,25); h=.123; th=.071; length=.206; eye_z=-.112
        bands=[(-.103,-.068),(.012,.049),(.135,.164)]
    elif species=='tang':
        body_color=(31,83,220); h=.137; th=.055; length=.224; eye_z=-.133
        bands=[]
    else:
        body_color=(232,215,172); h=.207; th=.052; length=.161; eye_z=-.081
        bands=[]
    # UV-sectioned body with species stripes (vertex colors per face)
    theta_n=32; zs=np.linspace(-length,length,40)
    vs=[]; faces=[]; fc=[]
    for j,z in enumerate(zs):
        envelope=max(.012,math.sqrt(max(0,1-(z/length)**2)))
        # round cheeks and tapers for stable silhouette
        for i in range(theta_n):
            a=2*math.pi*i/theta_n
            vs.append([th*envelope*math.cos(a),h*envelope*math.sin(a),z])
    for j in range(len(zs)-1):
        zmid=(zs[j]+zs[j+1])/2
        for i in range(theta_n):
            ni=(i+1)%theta_n
            faces.extend([[j*theta_n+i,j*theta_n+ni,(j+1)*theta_n+i],[(j+1)*theta_n+i,j*theta_n+ni,(j+1)*theta_n+ni]])
            col=body_color
            if species=='clown':
                for lo,hi in bands:
                    if lo<=zmid<=hi:
                        col=(246,247,237) if lo+.006<zmid<hi-.006 else (32,40,49)
            if species=='tang':
                # high-contrast black crescent on both flanks
                if abs(zmid)<.132 and abs(math.sin(2*math.pi*i/theta_n))<.42:
                    col=(12,30,88)
            if species=='angel':
                if abs(zmid)<.125 and (int((zmid+.2)/.032)%2==0):
                    col=(188,150,108)
            fc.extend([[*col,255],[*col,255]])
    mesh=trimesh.Trimesh(vertices=vs,faces=faces,process=False)
    mesh.visual.face_colors=np.asarray(fc,dtype=np.uint8)
    scene.add_geometry(mesh,geom_name='Body',node_name='Body')
    # Eyes on both flanks
    for sign in [-1,1]:
        scene.add_geometry(ellipsoid((sign*th*.89,h*.14,eye_z),(.015,.019,.015),(250,248,244)),geom_name='EyeWhite',node_name=f'EyeWhite{sign}')
        scene.add_geometry(ellipsoid((sign*(th*.89+.01),h*.14,eye_z),(.009,.013,.011),(8,18,28)),geom_name='Pupil',node_name=f'Pupil{sign}')
    tailcolor=(255,204,33) if species=='tang' else ((246,117,28) if species=='clown' else (211,181,117))
    # Tail node pivot at rear; animate this named node
    tail=fin_polygon([(-.017,0),(.070,.090),(.030,.156),(0,.102),(-.033,.156),(-.079,.090)],.010,tailcolor)
    scene.add_geometry(tail,geom_name='TailGeometry',node_name='Tail', transform=trimesh.transformations.translation_matrix([0,0,length*.86]))
    if species=='angel':
        dorsal=[(h*.67,-.14),(h*1.65,-.125),(h*1.34,.115),(h*.42,.11)]
        ventral=[(-h*.62,-.11),(-h*1.60,-.14),(-h*1.25,.115),(-h*.46,.09)]
    else:
        dorsal=[(h*.55,-.08),(h*1.44,-.045),(h*1.36,.07),(h*.54,.135)]
        ventral=[(-h*.48,-.01),(-h*1.05,.065),(-h*.68,.135)]
    fin_color=(246,174,41) if species=='clown' else ((31,83,170) if species=='tang' else (204,165,102))
    scene.add_geometry(fin_polygon(dorsal,.009,fin_color),geom_name='Dorsal',node_name='Dorsal')
    scene.add_geometry(fin_polygon(ventral,.009,fin_color),geom_name='Ventral',node_name='Ventral')
    for sign in [-1,1]:
        pectoral=fin_polygon([(-.012,-.035),(-.062,.055),(.028,.092)],.007,fin_color,sign*(th*.86))
        scene.add_geometry(pectoral,geom_name='Fin',node_name='Fin'+('L' if sign>0 else 'R'))
    # distinct striped angelfish long threadlike pelvic fins
    if species=='angel':
        for sign in [-1,1]:
            scene.add_geometry(cylinder_between((sign*.018,-h*.58,-.05),(sign*.04,-h*1.68,.05),.004,(222,204,166)),geom_name='ThreadFin',node_name='Thread'+str(sign))
    scene.export(str(outfile),file_type='glb')
    print(outfile.name,round(outfile.stat().st_size/1024),'KB')

for sp,fn in [('clown','clownfish.glb'),('tang','blue-tang.glb'),('angel','angelfish.glb')]:
    build_fish(sp, MOD/fn)

# Tank geom: sand, rim, pebbles and rocks; plant & coral layouts are added live for themes.
random.seed(44)
scene=trimesh.Scene()
scene.add_geometry(mesh_color(trimesh.creation.box(extents=[1.28,.035,.84]),(220,193,146)),geom_name='Sand',node_name='Sand',transform=trimesh.transformations.translation_matrix([0,.015,0]))
for i in range(28):
    x=random.uniform(-.55,.55); z=random.uniform(-.35,.35)
    r=random.uniform(.009,.035)
    col=random.choice([(107,124,139),(90,112,115),(154,143,118),(192,169,135)])
    scene.add_geometry(ellipsoid((x,.035+r*.55,z),(r*1.4,r*.65,r),col,1),geom_name='Pebble',node_name=f'Pebble{i}')
for i,(x,z) in enumerate([(-.46,-.22),(.42,.24),(-.31,.22)]):
    scene.add_geometry(ellipsoid((x,.065,z),(.09,.069,.057),(95,110,120),2),geom_name='Rock',node_name=f'Rock{i}')
scene.export(str(MOD/'aquarium.glb'),file_type='glb')

# Reuse the actual grayscale tracking image pixels stored in a sample .mind file included
# in the user-provided web-ar-Image-Tracking archive. The matching data was originally
# compiled from a higher-res image. The reconstruction is testable but NOT validated
# as equivalent until the real iPhone recognizes the print.
candidates=[ROOT/'web-ar-Image-Tracking-main.zip', ROOT.parent/'web-ar-Image-Tracking-main.zip',Path('/mnt/data/web-ar-Image-Tracking-main.zip')]
zpath=next((p for p in candidates if p.exists()),candidates[0])
if not zpath.exists():
    print('Source tracking archive unavailable; existing marker assets unchanged.')
else:
    with zipfile.ZipFile(zpath) as z:
        src = z.read('web-ar-Image-Tracking-main/assets/Mind/targets.mind')
        licensefile=z.read('web-ar-Image-Tracking-main/LICENSE')
    bundle=msgpack.unpackb(src,raw=False)
    data=bundle['dataList'][0]
    single={'v':bundle['v'],'dataList':[data]}
    (MARK/'targets.mind').write_bytes(msgpack.packb(single,use_bin_type=True))
    a=data['trackingData'][0]
    img=Image.frombytes('L',(a['width'],a['height']),a['data'])
    # Exactly the same aspect ratio; use bilinear to reduce pixel-grid artifacts.
    img=img.resize((data['targetImage']['width'],data['targetImage']['height']), Image.Resampling.BICUBIC)
    img.save(MARK/'marker.png', optimize=True)
    (ROOT/'third_party'/'source-marker-GPL-3.0.txt').write_bytes(licensefile)

    # A5 printable marker, exact PNG placed inside page with surrounding margin
    pdf=Canvas(str(MARK/'marker.pdf'),pagesize=(420,595))
    W,H=420,595
    pdf.setFillColor(HexColor('#051629'));pdf.rect(0,0,W,H,fill=1,stroke=0)
    pdf.setFillColor(HexColor('#73e9ed'));pdf.setFont('Helvetica-Bold',24);pdf.drawCentredString(W/2,H-57,'AR AQUARIUM')
    pdf.setFillColor(white);pdf.setFont('Helvetica',11);pdf.drawCentredString(W/2,H-78,'IMAGE TRACKING  /  MARKER 01')
    w=352;h=w*img.height/img.width;x=(W-w)/2;y=145
    pdf.drawImage(ImageReader(img.convert('RGB')),x,y,width=w,height=h,mask='auto')
    pdfmetrics.registerFont(TTFont('DejaVu', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
    pdf.setFillColor(HexColor('#b9e0e8'));pdf.setFont('DejaVu',8.2)
    pdf.drawCentredString(W/2,118,'Маркердің суретін толық көрсетіңіз.')
    pdf.drawCentredString(W/2,103,'iPhone камерасын ортадағы суретке бағыттаңыз.')
    pdf.drawCentredString(W/2,88,'Күңгірт қағазға 100% өлшеммен басып шығарыңыз.')
    pdf.showPage();pdf.save()
    print('Marker built from user-uploaded sample .mind tracking bytes', (MARK/'targets.mind').stat().st_size)

"""G2: panorama Tatr na stronie (wariant B, zaakceptowany przez Michała 26.10).

Kolejność (uruchamiać w tym katalogu): compute.py (kąty z DEM Terrarium z13) → trace.py (linia grani ze zrzutów
PeakFindera; wynik trace_raw.json jest już zapisany) → fuse.py (grań PeakFindera dopasowana do DEM) → edges.py
(linie grzbietów wewnątrz masywu) → gen.py. Giewont (jako jedyny poza linią grani Tatr, niższy i bliższy niż Czerwone Wierchy) ma własną warstwę „warstwa-giewont”.
Łamane są upraszczane (RDP, 0,3 px), żeby SVG ważył kilkadziesiąt KB. Wynik: G2_panorama_wariant_B.svg i G2_panorama.json, kopiowane do
public/ilustracje/G2_panorama.*. Poprzednia, gładka wersja: public/ilustracje/G2_panorama_poprzednia.svg (../panorama.py).
"""
import sys, math, json, pickle, numpy as np
sys.path.insert(0,str(__import__('pathlib').Path(__file__).resolve().parents[1]))
from tokeny import z_zapasem
from dem_hi import elev, SITE
z=np.load('ang.npz'); ang=z['ang'].astype(float); azs=z['azs']; d=z['d']; H0=float(z['H0'])
fused=np.load('fused.npy'); lines=pickle.load(open('edges.pkl','rb'))
AZ0,AZ1,STEP=124.0,240.0,0.02
R=6371000.0
sky=ang.max(1)
def band(d0,d1):
    m=(d>=d0)&(d<d1); return ang[:,m].max(1)
far,mid,near=band(9000,1e9),band(2500,9000),band(80,2500)
def sm(row,n):
    k=np.ones(n)/n; return np.convolve(np.pad(row,n//2,mode='edge'),k,mode='valid')[:len(row)]
delta=fused-sky
far_d=np.where(far>=sky-0.02,far+delta,far)
mid_d=np.where((mid>=sky-0.02),mid+delta,mid)
mid_d=sm(mid_d,5); near_d=sm(near,31)

# Giewont: jako jedyny nie leży w linii grani Tatr. Z osady (ok. 13,8 km) jest niższy i bliższy niż Czerwone Wierchy
# (15,6 km) i zasłania ich podnóże, więc dostaje własną warstwę: najwyższy kąt terenu w odległości 9–14,2 km,
# w oknie azymutów wokół masywu, z łagodnym zejściem na brzegach okna.
GW_D=(9000,14500); GW_AZ=(211.0,230.0); GW_TAPER=1.8; GW_DROP=1.6
gw_raw=sm(ang[:,(d>=GW_D[0])&(d<GW_D[1])].max(1),3)   # lekko: wierzchołek ma zostać ostry
def smooth01(t): t=np.clip(t,0,1); return t*t*(3-2*t)
# Zarys Giewontu odwzorowany ze zrzutu PeakFindera 07.png (środek 222°, F=1693,6 px, CX=701,5, linia horyzontu y=426; te same stałe co w trace.py).
# GW_B: grań masywu Giewontu (od lewego zbocza, przez poszarpany wierzchołek, po prawe zbocze); GW_A: ciemny garb z przodu (Krokiew, 1378 m).
# Punkty (x, y) w pikselach zrzutu 07.png: grań wyśledzona kolumna po kolumnie (programowanie dynamiczne po ciemności pikseli, pasmo ±5 px wokół ręcznego zarysu, wygładzenie 3 px).
GW_B=[(470,386.8),(472,385.8),(474,383.9),(476,382.7),(478,380.9),(480,379.3),(482,378.1),(484,376.9),(486,376.4),(488,374.9),(490,373.7),(492,372.8),(494,371.6),(496,370.4),(498,369.2),(500,368.4),(502,367.4),(504,366.9),(506,366.3),(508,365.4),(510,364.8),(512,364.9),(514,364.4),(516,364.1),(518,363.6),(520,362.3),(522,361.0),(524,360.0),(526,359.7),(528,359.0),(530,358.0),(532,357.0),(534,356.0),(536,355.1),(538,354.4),(540,353.2),(542,352.3),(544,351.4),(546,350.8),(548,349.6),(550,348.7),(552,347.7),(554,348.0),(556,348.0),(558,347.7),(560,347.8),(562,348.1),(564,347.2),(566,346.6),(568,346.3),(570,345.6),(572,345.2),(574,344.3),(576,343.8),(578,343.3),(580,342.5),(582,342.0),(584,340.8),(586,339.3),(588,339.2),(590,339.6),(592,338.9),(594,337.2),(596,336.1),(598,336.0),(600,336.0),(602,335.0),(604,333.0),(606,331.3),(608,330.7),(610,329.9),(612,329.8),(614,328.5),(616,326.9),(618,325.2),(620,324.0),(622,322.7),(624,321.2),(626,319.7),(628,318.8),(630,319.0),(632,320.1),(634,320.5),(636,319.1),(638,317.3),(640,317.4),(642,317.7),(644,317.3),(646,316.6),(648,316.0),(650,316.2),(652,318.2),(654,319.5),(656,319.4),(658,318.6),(660,317.8),(662,317.1),(664,316.7),(666,317.7),(668,318.3),(670,318.4),(672,319.4),(674,320.2),(676,321.6),(678,323.0),(680,325.0),(682,327.8),(684,330.0),(686,333.0),(688,336.0),(690,339.0),(692,341.9),(694,344.7),(696,347.7),(698,350.7),(700,353.0),(702,355.3),(704,358.8),(706,362.3),(708,365.0),(710,367.4),(712,370.3),(714,375.7),(716,377.6),(718,377.0),(720,378.3),(722,379.7)]
GW_A=[(470,400.2),(472,400.8),(474,401.7),(476,402.5),(478,403.3),(480,404.0),(482,404.8),(484,405.1),(486,405.5),(488,405.9),(490,406.4),(492,407.2),(494,408.4),(496,409.8),(498,410.4),(500,409.8),(502,408.6),(504,407.8),(506,406.8),(508,406.4),(510,406.2),(512,406.8),(514,407.6),(516,408.0),(518,407.8),(520,407.5),(522,406.9),(524,406.1),(526,405.0),(528,404.1),(530,402.9),(532,401.8),(534,400.3),(536,398.3),(538,395.2),(540,392.1),(542,390.1),(544,389.0),(546,387.9),(548,386.5),(550,385.3),(552,384.1),(554,382.8),(556,381.8),(558,380.5),(560,379.3),(562,378.4),(564,378.2),(566,378.5),(568,379.1),(570,379.5),(572,379.6),(574,379.3),(576,378.4),(578,377.7),(580,376.8),(582,375.9),(584,374.9),(586,373.8),(588,373.3),(590,373.3),(592,374.3),(594,374.9),(596,375.7),(598,376.6),(600,377.7),(602,378.8),(604,379.8),(606,380.8),(608,382.0),(610,383.4),(612,385.0),(614,386.7),(616,388.1),(618,389.3),(620,390.4),(622,391.7),(624,393.1),(626,394.1),(628,395.0),(630,395.6),(632,396.5),(634,396.7),(636,397.5),(638,397.8),(640,398.3),(642,398.7),(644,399.3),(646,399.5),(648,400.0),(650,400.4),(652,400.9),(654,401.0),(656,400.9),(658,401.2),(660,401.5),(662,402.0),(664,402.9),(666,403.6),(668,404.1),(670,404.6),(672,405.2),(674,405.6),(676,406.4),(678,407.0),(680,407.6),(682,408.2),(684,408.6),(686,409.2),(688,409.6),(690,410.1),(692,410.4),(694,410.8),(696,411.2),(698,411.6),(700,412.2),(702,412.8),(704,413.6),(706,414.2),(708,414.6),(710,415.0),(712,415.8),(714,416.8),(716,418.0),(718,419.4),(720,420.6),(722,421.8),(724,422.8),(726,423.8),(728,424.8),(730,425.9),(732,426.8),(734,427.8),(736,428.6),(738,429.4),(740,430.4),(742,431.6),(744,433.2),(746,434.6),(748,436.0),(750,437.1),(752,438.2),(754,439.4),(756,440.6),(758,442.2),(760,443.4)]
PF_F,PF_CX,PF_C,PF_CY=1693.6,701.5,222.0,426.0
def pf_pts(pts):
    out=[]
    for px,py in pts:
        th=math.atan((px-PF_CX)/PF_F); out.append((PF_C+math.degrees(th), math.degrees(math.atan((PF_CY-py)*math.cos(th)/PF_F))))
    return out
GW_B_AE=pf_pts(GW_B); GW_A_AE=pf_pts(GW_A)
gw_w=smooth01((azs-GW_AZ[0])/GW_TAPER)*smooth01((GW_AZ[1]-azs)/GW_TAPER)   # 1 w środku okna, 0 poza nim
gw_d=np.minimum(gw_raw-GW_DROP*(1-gw_w), far_d-0.02)
_ba=np.array([p[0] for p in GW_B_AE]); _be=np.array([p[1] for p in GW_B_AE])
_in=(azs>=_ba[0])&(azs<=_ba[-1])
_wb=smooth01((azs-_ba[0])/0.5)*smooth01((_ba[-1]-azs)/0.8)   # miękkie przejście na brzegach zarysu
_tb=np.interp(azs,_ba,_be)
gw_d=np.where(_in,np.minimum(gw_d*(1-_wb)+_tb*_wb, far_d-0.02),gw_d)
gw_k=int(np.argmax(np.where((azs>219.5)&(azs<222.0),gw_d,-9)))                  # wierzchołek Giewontu
gw_on=gw_w>0.002                                                              # tam rysujemy warstwę

PEAKS=[("kominiarski-wierch","Kominiarski Wierch",1829,49.24081,19.83554),("ciemniak","Ciemniak",2096,49.23101,19.90341),
("czerwone-wierchy","Czerwone Wierchy",2122,49.23166,19.90949),("giewont","Giewont",1894,49.25095,19.93410),
("swinica","Świnica",2301,49.21942,20.00931),("woloszyn","Wołoszyn",2151,49.23055,20.05559),("gerlach","Gerlach",2655,49.16403,20.13406),
("lodowy","Lodowy Szczyt",2627,49.19855,20.18277),("lomnica","Łomnica",2634,49.19514,20.21303),("hawran","Hawrań",2152,49.24847,20.19769)]
def bearing_dist(lat1,lon1,lat2,lon2):
    p1,p2=math.radians(lat1),math.radians(lat2); dl=math.radians(lon2-lon1)
    b=math.degrees(math.atan2(math.sin(dl)*math.cos(p2),math.cos(p1)*math.sin(p2)-math.sin(p1)*math.cos(p2)*math.cos(dl)))%360
    dd=2*R*math.asin(math.sqrt(math.sin((p2-p1)/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2)); return b,dd
def snap(lat,lon,r=150):
    best=(float(elev(lat,lon)),lat,lon)
    for dy in range(-r,r+1,15):
        for dx in range(-r,r+1,15):
            la=lat+dy/111320; lo=lon+dx/(111320*math.cos(math.radians(lat))); e=float(elev(la,lo))
            if e>best[0]: best=(e,la,lo)
    return best
# Azymut znacznika = wierzchołek na grani ze zrzutów PeakFindera (poprawka 12.2026: porównanie z PF wykazało odchyłki od azymutu
# liczonego ze współrzędnych/DEM). Brak wpisu = azymut ze współrzędnych wierzchołka dosuniętych do maksimum DEM.
# Wołoszyn (podpis i 2151 m wg Michała, 5.12.2026) stoi na Skrajnym Wołoszynie, 178,25° wg linii podpisu „Skrajny Wołoszyn” na zrzucie PF 05.png (Pośredni to ok. 180,5°, najwyższy punkt masywu ok. 183°).
PF_AZ={"lomnica":145.78,"lodowy":150.82,"swinica":194.0,"czerwone-wierchy":219.9,"woloszyn":178.25}
peaks=[]
for slug,name,h,lat,lon in PEAKS:
    e,la,lo=snap(lat,lon) if slug!='woloszyn' else (None,lat,lon); az,dd=bearing_dist(*SITE,la,lo)
    az=PF_AZ.get(slug,az)
    k=int(round((az-AZ0)/STEP))
    if slug=='giewont': k=k-15+int(np.argmax(gw_d[k-15:k+16]))                 # wierzchołek na własnej warstwie Giewontu
    else: k=k-6+int(np.argmax(far_d[k-6:k+7]))  # wierzchołek na rysowanej grani (±0,12°)
    peaks.append(dict(slug=slug,name=name,height=h,az=round(az,2),dist_km=round(dd/1000,1),k=k))

W=3200; PX=W/(AZ1-AZ0); xs=(azs-AZ0)*PX; amin=-0.8
H=407  # jak poprzednia wersja (układ sceny na głównej liczy na 3200×407)
def y(a): return H-(a-amin)*PX
EPS=0.3  # tolerancja uproszczenia łamanych w px (SVG ma 3200 px szerokości)
def rdp(pts,eps=EPS):
    if len(pts)<3: return pts
    (x0,y0),(x1,y1)=pts[0],pts[-1]; dx,dy=x1-x0,y1-y0; n=math.hypot(dx,dy) or 1e-9
    dm,im=0,0
    for i in range(1,len(pts)-1):
        dd=abs(dy*(pts[i][0]-x0)-dx*(pts[i][1]-y0))/n
        if dd>dm: dm,im=dd,i
    if dm<=eps: return [pts[0],pts[-1]]
    return rdp(pts[:im+1],eps)[:-1]+rdp(pts[im:],eps)
def fmt(pts): return " ".join(f"{x:.1f}".rstrip('0').rstrip('.')+","+f"{yy:.1f}".rstrip('0').rstrip('.') for x,yy in pts)
def path(row,xs_=None,mask=None):
    pts=[(x,y(a)) for x,a in zip(xs,np.maximum(row,amin))]
    if mask is not None: pts=[q for q,m in zip(pts,mask) if m]
    pts=rdp(pts)
    return f"M{fmt([(pts[0][0],H)])} {fmt(pts)} {fmt([(pts[-1][0],H)])}Z" if mask is not None else f"M0,{H} {fmt(pts)} {W},{H}Z"
def poly(pts): return "M"+fmt(rdp(pts))

def svg(variant):
    st=('.niebo{fill:var(--color-tlo)}.fill-far{fill:var(--color-tlo-2);stroke:var(--color-atrament);stroke-width:1.1;stroke-linejoin:round;vector-effect:non-scaling-stroke}'
        '.fill-giewont{fill:var(--color-tlo-2);stroke:none}.gs{stop-color:var(--color-atrament)}.line-giewont{fill:none;stroke:url(#g2-gw);stroke-width:1;stroke-linejoin:round;vector-effect:non-scaling-stroke}.line-przod{fill:none;stroke:var(--color-atrament);stroke-width:1.2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}'
        '.grzbiet-g{stroke-width:.8;opacity:.6}.fill-mid{fill:var(--color-poziomica);opacity:.35}.fill-near{fill:var(--color-poziomica);opacity:.7}'
        '.line{stroke:var(--color-atrament);stroke-width:1;fill:none;vector-effect:non-scaling-stroke}.accent{fill:var(--color-bursztyn)}'
        '.grzbiet{stroke:var(--color-atrament);fill:none;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}'
        '.grzbiet-t{stroke-width:.8;opacity:.55}.grzbiet-p{stroke-width:.7;opacity:.3}'
        '.peak-name{font:700 22px var(--font-tabliczka,Georgia,serif);letter-spacing:.1em;text-transform:uppercase;fill:var(--color-atrament)}'
        '.peak-h{font:500 18px var(--font-ui,sans-serif);letter-spacing:.06em;fill:var(--color-wyciszony)}')
    L=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-labelledby="g2-title" class="mo-ilustracja mo-panorama-svg">',
       '<title id="g2-title">Panorama Tatr z Matygowej Osady: dziesięć szczytów, od których domy i apartamenty biorą nazwy</title>',
       f'<style>{st}</style>', f'<rect id="niebo" class="niebo" width="{W}" height="{H}"/>',
       f'<g id="warstwa-tatry"><path class="fill-far" d="{path(far_d)}"/>']
    if variant=='B':
        cover_t=np.maximum(mid_d,near_d)  # Tatry: rysuj tylko nad Podhalem
        cover_f=np.where(gw_on,np.maximum(cover_t,gw_d),cover_t)  # dalsze grzbiety chowają się za Giewontem
        segs_t=[]; segs_g=[]; segs_p=[]
        for pts in lines:
            dist=np.median([p[2] for p in pts]); tatry=dist>=9000; gw=tatry and dist<GW_D[1] and gw_on[pts[len(pts)//2][0]]
            tgt=segs_g if gw else segs_t if tatry else segs_p
            cur=[]
            for kk,a,dd in pts:
                top=gw_d[kk] if gw else far_d[kk] if tatry else mid_d[kk]
                lim=cover_t[kk] if gw else cover_f[kk] if tatry else near_d[kk]
                ok=(a<top-0.04) and (a>lim+0.01)
                if ok: cur.append((xs[kk],y(a)))
                elif cur:
                    if len(cur)>=10: tgt.append(cur)
                    cur=[]
            if len(cur)>=10: tgt.append(cur)
        L.append('<g id="grzbiety-tatry" class="grzbiet grzbiet-t">'+''.join(f'<path d="{poly(s[::2]+[s[-1]])}"/>' for s in segs_t)+'</g>')
        L.append('</g>')
        gw_line=[(x,y(a)) for x,a,m in zip(xs,gw_d,gw_on&(gw_d>cover_t+0.05)) if m]
        gx0,gx1,gxs=gw_line[0][0],gw_line[-1][0],xs[gw_k]
        # kontur: wyraźny na obu zboczach aż do podstawy (jak na PeakFinderze), zanika dopiero na samych końcach
        stops=[(gx0,0),(gx0+(gxs-gx0)*.12,.7),(gxs-30,.8),(gxs+10,.8),(gxs+120,.75),(gx1-(gx1-gxs)*.15,.7),(gx1,0)]   # na PF zarys masywu jest średnio ciemny; ciemny jest garb z przodu
        L.append('<defs><linearGradient id="g2-gw" gradientUnits="userSpaceOnUse" x1="%.1f" x2="%.1f" y1="0" y2="0">'%(gx0,gx1)+''.join('<stop offset="%.3f" stop-opacity="%s" class="gs"/>'%((x-gx0)/(gx1-gx0),o) for x,o in stops)+'</linearGradient></defs>')
        L.append(f'<g id="warstwa-giewont"><path class="fill-giewont" d="{path(gw_d,mask=gw_on)}"/>'
                 f'<g class="grzbiet grzbiet-g">'+''.join(f'<path d="{poly(s[::2]+[s[-1]])}"/>' for s in segs_g)+'</g>'
                 f'<path class="line-giewont" d="{poly(gw_line)}"/>'
                 f'<path class="line-przod" d="{poly([((a-AZ0)*PX,y(e)) for a,e in GW_A_AE if AZ0<a<AZ1])}"/></g>')
        L.append(f'<g id="warstwa-podhale"><path class="fill-mid" d="{path(mid_d)}"/></g>')
    L.append(f'<g id="warstwa-osada"><path class="fill-near" d="{path(near_d)}"/></g>')
    L.append('<g id="szczyty">')
    boxes=[]
    def free(x0,x1,y0,y1,lx,ly1):
        for b0,b1,c0,c1 in boxes:
            if x0<b1+12 and x1>b0-12 and y0<c1+6 and y1>c0-6: return False
            if b0-6<lx<b1+6 and c1>y1 and c0<ly1: return False
        return True
    vis=sorted(peaks,key=lambda q:q['k']); groups=[]
    for p in vis:
        if groups and xs[p['k']]-xs[groups[-1][-1]['k']]<120: groups[-1].append(p)
        else: groups.append([p])
    for g in sorted(groups,key=lambda g:-max(p['height'] for p in g)):
        halfs=[len(p['name'])*9.5+8 for p in g]; total=sum(2*h for h in halfs)+32*(len(g)-1)
        pxs=[xs[p['k']] for p in g]; pys=[y((gw_d if p['slug']=='giewont' else far_d)[p['k']]) for p in g]
        x0=max(8,min(W-8-total,sum(pxs)/len(pxs)-total/2)); top=min(pys)-130-(40 if len(g)>1 else 0)
        while top>20 and not free(x0,x0+total,top,top+52,pxs[0],max(pys)): top-=6
        boxes.append((x0,x0+total,top,top+52)); cx=x0
        for p,half,x,yy in zip(g,halfs,pxs,pys):
            r,lx=top-yy,cx+half-x; knee=f"0,{r+100:.0f} " if len(g)>1 else ""
            L.append(f'<g id="p-{p["slug"]}" data-height="{p["height"]}" data-azimuth="{p["az"]}" data-distance-km="{p["dist_km"]}" transform="translate({x:.1f} {yy:.1f})">'
                     f'<polyline class="line" points="0,-14 {knee}{lx:.0f},{r+60:.0f}"/><circle class="accent" r="6"/>'
                     f'<text class="peak-name" x="{lx:.0f}" y="{r+22:.0f}" text-anchor="middle">{p["name"]}</text><text class="peak-h" x="{lx:.0f}" y="{r+46:.0f}" text-anchor="middle">{p["height"]} m</text></g>')
            cx+=2*half+32
    L.append('</g></svg>')
    return z_zapasem("\n".join(L))
for v in 'AB': open(f'G2_panorama_wariant_{v}.svg','w').write(svg(v))
json.dump({"site":SITE,"eyeM":round(H0),"azimuthFrom":AZ0,"azimuthTo":AZ1,"verticalExaggeration":1.0,"source":"grań ze zrzutów PeakFindera dopasowana do DEM Terrarium z13",
  "peaks":[{k:v for k,v in p.items() if k!='k'} for p in peaks]},open('G2_panorama.json','w'),ensure_ascii=False,indent=1)
print('H',H, [ (p['slug'],p['az']) for p in peaks])

"""Bereinigte Atlasumrisse -> umrisse.json: je Karte/Reich Geometrie (Küste aus land.json), Kartenfeld, Lagefehler."""
import json,numpy as np
from flaechen import *
from shapely.geometry import Point,MultiPolygon
from shapely import set_precision
def feld(k):
    f=K[k][1]; x0,y0,x1,y1=[v*f for v in S[k]['rahmen']]; p=Polygon([(x0,y0),(x1,y0),(x1,y1),(x0,y1)])
    for m in S[k]['maske']: p=p.difference(box(*[v*f for v in m]).buffer(2))
    p=max(getattr(p,'geoms',[p]),key=lambda a:a.area); a=np.array(p.exterior.segmentize(60).coords); return Polygon(fit(k).ll(a)[:,::-1]).buffer(0)
def teile(g): return [p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon']
def sauber(g,k,n,extra=(),kueste=.55,offen=.0,loch=1.5):
    """Teile mit Startpunkt behalten; Löcher (Schrift/Seen) < loch Grad² schließen; bis zur Küste auffüllen; auf Land zuschneiden."""
    f=K[k][1]; pts=[Point(*fit(k).ll(np.array([[x*f,y*f]],float))[0][::-1]) for x,y in list(S[k]['k'][n])+list(extra)]
    g=g.buffer(.06).buffer(-.06-offen).buffer(offen)
    t=[p for p in teile(g) if any(p.buffer(.05).contains(q) for q in pts)]
    g=unary_union([Polygon(p.exterior,[r for r in p.interiors if Polygon(r).area>loch]) for p in t])
    return g
def kueste(g,nachbarn,d=.5,amax=.6):
    """Küstenstreifen: Land innerhalb d Grad, das zwischen Umriss und Meer liegt und keinem Nachbarn der Karte gehört."""
    b=box(*g.bounds).buffer(1.5); Lk=L.intersection(b).simplify(.02); KL=Lk.boundary.difference(b.boundary.buffer(.01)); g=g.simplify(.015)
    s=KL.simplify(.05).buffer(d,quad_segs=3).intersection(Lk).intersection(g.simplify(.05).buffer(d,quad_segs=3)).difference(g)
    if nachbarn is not None: s=s.difference(nachbarn)
    KB=KL.buffer(.03,quad_segs=1)
    # nur Streifen zwischen Fläche und Küste: Teile, die beides berühren und schmal sind
    out=[p for p in teile(s.buffer(0)) if p.area<amax and p.distance(KL)<.02 and p.distance(g)<.02 and (p.boundary.intersection(KB).length>.3*p.length)]
    return unary_union([g]+out).buffer(.01).buffer(-.01).intersection(Lk)
roh={k:{n:shape(g).buffer(0) for n,g in json.load(open(f'{ARBEIT}roh_{k}.json')).items()} for k in S}
U={}
def setze(k,n,g,name=None):
    U[(k,name or n)]=set_precision(unary_union([p for p in teile(g.buffer(0)) if p.area>.02]).simplify(.03),.001)
B={}
for k,ns in {'p29':['kusch','xiong'],'d_han':['han1','han2','han3'],'d_sas':['sasan'],'p14a':['seleu','ptol'],'p14b':['seleu','ptol','parth','baktr'],'b_260L':['seleu','ptol'],'b_260R':['seleu','maurya'],
             'b_parth':['parth','arm'],'b_sasL':['sasan','arm'],'b_sasR':['sasan']}.items():
    for n in ns: B[k,n]=sauber(roh[k][n],k,n,offen={('p29','xiong'):1.1,('p29','kusch'):.55,('d_han','han2'):.25,('d_han','han1'):.25}.get((k,n),.05),loch=6,extra={('d_han','han2'):[(1140,1000),(1000,1100),(1150,1090),(1080,1190),(1010,1270)],('d_han','han1'):[(1130,900),(1200,1000),(1060,770),(960,720)]}.get((k,n),()))
_h=roh['d_han']['han3'].buffer(.8).buffer(-.8).difference(unary_union([B['d_han','han1'],B['d_han','han2']])); _h=_h.buffer(-.15).buffer(.15)
B['d_han','han3']=Polygon(max(teile(_h),key=lambda p:p.area).exterior)
# d_sas: Hunnengrenze (Band) und Lichtstreifen des Scanners innerhalb der Sasanidenfläche schließen
hx=[(1090,290),(1190,470),(1270,590),(1235,850),(1320,960),(1535,1135),(1672,935),(1672,300),(1560,470),(1260,300)]
B['d_sas','sasan']=B['d_sas','sasan'].buffer(.45).buffer(-.45)
# Drei-Reiche-Grenze (graues Band, Zustand nach 220) liegt über den Han-Flächen: schließen, Rest nach Nachbarschaft
_a,_b=B['d_han','han1'],B['d_han','han2']; _g=unary_union([_a,_b]).buffer(.75).buffer(-.75); _g=unary_union([Polygon(p.exterior,[r for r in p.interiors if Polygon(r).area>4]) for p in teile(_g)])
_g=_g.difference(roh['d_han']['han3'].buffer(.1)); _r=_g.difference(unary_union([_a,_b]))
_n=[p for p in teile(_r)]; B['d_han','han1']=unary_union([_a]+[p.intersection(_a.buffer(.75)) for p in _n]).difference(_b).buffer(.02); B['d_han','han2']=_g.difference(B['d_han','han1'])
if __name__=='__main__':
    for (k,n),g in B.items():
        nb=unary_union([h for (k2,m),h in B.items() if k2==k and m!=n]) if sum(k2==k for k2,_ in B)>1 else None
        setze(k,n,kueste(g,nb,**({'d':1.7,'amax':9} if k=='d_han' and n!='han3' else {})))
    # Doppelseiten: linke und rechte Buchseite vereinigen, Falz (bis 1,2°) schließen
    for l,r,n,z in (('b_260L','b_260R','seleu','b_260'),('b_sasL','b_sasR','sasan','b_sas')):
        a=unary_union([U.pop((l,n)),U.pop((r,n))]); falz=box(49.2,24,52.2,40); z2=a.union(a.intersection(falz.buffer(1)).buffer(.8).buffer(-.8).intersection(falz)); z2=z2.buffer(.12).buffer(-.12)
        z2=unary_union([Polygon(p.exterior,[q for q in p.interiors if Polygon(q).area>1.2]) for p in teile(z2)]).intersection(L.intersection(box(*a.bounds).buffer(1))); U[z,n]=set_precision(z2.buffer(0),.001)
    json.dump({'|'.join(a):mapping(g) for a,g in U.items()},open(ARBEIT+'umrisse.json','w'))
    json.dump({k:mapping(feld(k)) for k in S},open(ARBEIT+'felder.json','w'))
    for a,g in U.items(): print(a,round(g.area,1),len(teile(g)),[round(v,1) for v in g.bounds])

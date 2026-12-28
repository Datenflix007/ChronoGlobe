"""Schreibt kuratiert/atlas_umrisse.json aus den georeferenzierten Atlasflächen (umrisse.json, felder.json, roh_*.json)."""
import json,numpy as np
from reichskarten import *
# F: Reichsflächen des Stands VOR der Atlasübernahme (für Maurya-Osten und Hexi-Korridor nach Cliopatria): ARBEIT/reiche_alt.json
F=[(x['properties'],shape(x['geometry']).buffer(0)) for x in json.load(open(ARBEIT+'reiche_alt.json'))['regionen']]
def ist(r,j,art='kern'): return unary_union([g for p,g in F if p['reich']==r and p['von']<=j<(p['bis'] or 9999) and p.get('art','kern')==art])
UU={tuple(k.split('|')):shape(g).buffer(0) for k,g in json.load(open(ARBEIT+'umrisse.json')).items()}
FE={k:shape(g).buffer(0) for k,g in json.load(open(ARBEIT+'felder.json')).items()}
for k_,(l_,r_) in {'b_260':('b_260L','b_260R'),'b_sas':('b_sasL','b_sasR')}.items(): FE[k_]=unary_union([FE[l_],FE[r_]]).buffer(1).buffer(-1)
CG=REPO
def pix(k,pts):
    f=K[k][1]; return Polygon(fit(k).ll(np.array(pts,float)*f)[:,::-1]).buffer(0)
A={k:g for k,g in UU.items()}
P92='scan-putzger1992';D87='scan-duby1987';B16='scan-bryce2016'
KT={'p29':(P92,'S. 29','Karte I: Weltreiche in römischer Zeit','undatiert (römische Zeit)'),'p14a':(P92,'S. 14','Karte II: Diadochenreiche um 301 v. Chr. nach der Schlacht bei Ipsos','301 v. Chr.'),
'p14b':(P92,'S. 15','Karte III: Diadochenreiche um 200 v. Chr.','um 200 v. Chr.'),'p24':(P92,'S. 24','Das Römische Weltreich von 200 v. Chr. bis 117 n. Chr.','200 v. Chr. bis 117 n. Chr. in fünf Stufen'),
'd_han':(D87,'S. 220','La Chine des Han','206 v. Chr., Eroberungen bis 8 n. Chr., Protektorat 73–94'),'d_sas':(D87,'S. 194','L’Iran à l’époque sassanide (extension maximale)','größte Ausdehnung, ohne Jahr'),
'b_260':(B16,'S. 246 f.','The Seleucid and Ptolemaic empires c. 260 BC','um 260 v. Chr.'),'b_parth':(B16,'S. 270','The Parthian empire (early 2nd cent. AD)','frühes 2. Jh. n. Chr.'),'b_sas':(B16,'S. 280 f.','The Sasanian empire (mid 3rd cent. AD)','Mitte 3. Jh. n. Chr.')}
HALB={'b_260':['b_260L','b_260R'],'b_sas':['b_sasL','b_sasR']}
karten={}
for k,(q,s,t,z) in KT.items():
    gs=[fit(h) for h in HALB.get(k,[k])]
    karten[k]=dict(quelle=q,karte=s,titel=t,stand_der_karte=z,passpunkte=sum(g.n for g in gs),lagefehler_median_km=round(max(g.med for g in gs)),lagefehler_rms_km=round(max(g.rms for g in gs)),feld=mapping(set_precision(FE[k].simplify(.1),.01)))
um=[]
def voll(g): return unary_union([Polygon(p.exterior) for p in teile(g)])
for k_ in (('b_sas','sasan'),('b_260R','maurya')): A[k_]=A[k_].buffer(.45).buffer(-.45).intersection(L)
A['p29','kusch']=voll(A['p29','kusch'].buffer(1).buffer(-1)).intersection(L)
for k_ in (('p14a','ptol'),): A[k_]=A[k_].buffer(-.05).buffer(.05).intersection(L)
def add(reich,k,von,bis,g,zeit,name=None,feld=True,extra=None,anmerkung=None):
    g=unary_union([p for p in teile(g.buffer(0)) if p.area>.02]); g=unary_union(teile(set_precision(g.simplify(.02),.001)))
    d=dict(reich=reich,karte=k,von=von,bis=bis,zeitraum=zeit,feld=feld)
    if name: d['gebilde']=name
    if extra: d['weitere_quellen']=extra
    if anmerkung: d['anmerkung']=anmerkung
    d['geometry']=mapping(g); um.append(d); return g
# --- Diadochen
ost=pix('p14a',[(2012,345),(1980,325),(1950,290),(1885,270),(1810,265),(1760,280),(1690,315),(1620,345),(1555,365),(1515,382),(1490,405),(1500,440),(1520,490),(1540,550),(1570,585),(1600,605),(1605,640),(1590,690),(1592,790),(2012,810)])
s301=A['p14a','seleu']; west=s301.difference(ost)
add('seleu','p14a',-300,-281,west,'Karte 301 v. Chr.; gilt bis zur Schlacht bei Kurupedion 281 v. Chr.',anmerkung='Ohne das 304 v. Chr. an Sandrakottos (Maurya) abgetretene Gebiet (rote Linie der Karte). Hell getönte Einflussgebiete (Armenien, Atropatene, Kappadokien) sind nicht übernommen.')
mold=ist('maurya',-300); add('maurya','p14a',-300,-280,mold.difference(west).union(s301.intersection(ost)),'Grenze nach dem Vertrag von 304 v. Chr.',feld=False,extra=['cliopatria-2025'],anmerkung='Nur die Westgrenze (rote Linie) stammt aus der Karte, der Rest aus Cliopatria.')
kil=box(30,35.95,38,39).intersection(A['p14a','ptol']).difference(box(35.6,33,38,35.95))
add('ptol','p14a',-300,-280,A['p14a','ptol'].difference(kil),'Karte 301 v. Chr.; gilt bis zum Anschluss an die Karte um 260 v. Chr.',anmerkung='Abweichung vom Atlas: Putzger färbt auch das ebene Kilikien ptolemäisch. Bryce (S. 244, Lage nach Ipsos 301 v. Chr.) zeigt Kilikien nicht als ptolemäisch; es ist deshalb weggelassen. Zypern ist nach Putzger übernommen, Bryce S. 244 lässt es ebenfalls frei.')
add('seleu','b_260',-280,-247,A['b_260','seleu'],'Karte um 260 v. Chr.; gilt ab dem Gewinn Kleinasiens 281 v. Chr. bis zum Abfall Parthiens um 247 v. Chr.',anmerkung='Kappadokien wird nach dem Brill-Atlas (S. 115, 117) weiterhin abgezogen, obwohl Bryce es seleukidisch färbt.')
add('ptol','b_260',-280,-246,A['b_260L','ptol'],'Karte um 260 v. Chr.; gilt bis zum Dritten Syrischen Krieg 246 v. Chr.')
add('maurya','b_260',-280,-232,A['b_260R','maurya'],'Karte um 260 v. Chr.; gilt bis zum Tod Ashokas um 232 v. Chr.')
add('seleu','p14b',-200,-188,A['p14b','seleu'],'Karte um 200 v. Chr.; gilt bis zum Frieden von Apameia 188 v. Chr.')
add('seleu','p14b',-188,-171,A['p14b','seleu'].difference(box(24,35.5,33.4,43)).difference(box(24,37.5,36.6,43)),'Karte um 200 v. Chr., ohne das im Frieden von Apameia 188 v. Chr. abgetretene Kleinasien; Endjahr wie bei den Parthern (Annahme)',anmerkung='Kleinasien diesseits des Tauros ist abgezogen, Kilikien bleibt; die Schnittlinie am Tauros ist vereinfacht (33,4° O, 37,5° N).')
add('ptol','p14b',-200,-96,A['p14b','ptol'],'Karte um 200 v. Chr.; gilt bis zum Verlust der Kyrenaika 96 v. Chr. (Annahme: Umfang unverändert)')
add('parth','p14b',-200,-171,A['p14b','parth'],'Karte um 200 v. Chr.; gilt bis zum Regierungsantritt Mithradates’ I. um 171 v. Chr.')
add('weitere','p14b',-200,-171,A['p14b','baktr'],'Karte um 200 v. Chr.; Endjahr ist eine Annahme',name='Griechisch-Baktrisches Reich',anmerkung='Nur der dunkel getönte Kernraum. Die hellen Stufen (Arachosien, Gedrosien, Indusland) meinen laut Legende das 2.–1. Jh. v. Chr.')
# --- Parther, Sasaniden
add('parth','b_parth',100,165,A['b_parth','parth'],'Karte frühes 2. Jh. n. Chr.; gilt bis zum Partherkrieg des Lucius Verus (Annahme)')
add('sasan','b_sas',240,298,A['b_sas','sasan'],'Karte Mitte 3. Jh. n. Chr.; gilt bis zum Frieden von Nisibis 298 n. Chr. (Annahme)',anmerkung='Nordmesopotamien (Nisibis, Edessa) färbt Bryce sasanidisch; ChronoGlobe zeigt es bis 363 n. Chr. römisch (AWMC/Barrington), Rom hat bei Überlappung Vorrang.')
streit=pix('d_sas',[(-200,205),(330,205),(332,330),(270,378),(182,476),(125,482),(105,620),(62,642),(-200,660)])
add('sasan','d_sas',570,602,A['d_sas','sasan'].difference(streit),'Karte größte Ausdehnung ohne Jahr; nach dem Kartentext angesetzt ab 570 n. Chr. (Eingriff im Jemen, Sieg über die Hephthaliten) bis zum Krieg von 602',anmerkung='Das schraffierte, zwischen Sasaniden und Byzanz umstrittene Gebiet (Armenien, Nordmesopotamien) ist nicht übernommen. Der Jemen liegt außerhalb der Karte.')
# --- Han
h1,h2=B['d_han','han1'],B['d_han','han2']; kor=box(123.9,33,132,41.3)
g=kueste(h1.union(h2),None,d=1.7,amax=9); streif=g.difference(h1.union(h2)).difference(kor)
nord=box(95,29,124,45); H1=h1.union(streif.intersection(nord)).buffer(.03).buffer(-.03).intersection(L); H2=h2.union(streif.difference(nord)).union(kueste(h2.intersection(kor),None)).difference(H1).buffer(.03).buffer(-.03).intersection(L)
OR=[g for p,g in F if p['reich']=='han' and p['von']<=5<(p['bis'] or 999)]
alt={n:unary_union([g for p,g in F if p['reich']=='han' and p['von']<=5<(p['bis'] or 999) and p['name'].startswith(n)]).intersection(box(92,30,115,45)) for n in('Ordos','Hexi')}
alt['Ordos']=pix('d_han',[(955,690),(990,628),(1008,600),(1010,540),(1030,505),(1060,490),(1150,495),(1168,530),(1100,600),(1060,650)])
alt['Hexi']=alt['Hexi'].union(A['d_han','han3'].intersection(box(94.6,30,110,42.6)))
H1=H1.buffer(-.35).buffer(.35).intersection(L); H2=voll(H1.union(H2)).difference(H1).difference(box(126.6,41.2,135,45)).intersection(L)
korea=box(118,37,132,45); minyue=box(116.3,20,125,30.5); dian=box(95,21.5,106.3,30.5)
teil={'korea':H2.intersection(korea)}; teil['minyue']=H2.intersection(minyue).difference(korea); teil['dian']=H2.intersection(dian); teil['nanyue']=H2.difference(unary_union(list(teil.values())))
print('Ordos in H1?',[H1.contains(Point(*q)) for q in((107.5,39),(106.5,38.5),(109,39.5),(108,40))]);print({k:round(v.area,1) for k,v in teil.items()},{k:round(v.area,1) for k,v in alt.items()})
stufen=[(-206,[]),(-127,['Ordos']),(-121,['Hexi']),(-111,['nanyue']),(-110,['minyue']),(-109,['dian']),(-108,['korea'])]; G=H1
for i,(j,n) in enumerate(stufen):
    for x in n: G=G.union(alt.get(x) if x in alt else teil[x])
    e=stufen[i+1][0] if i+1<len(stufen) else 30
    add('han','d_han',j,e,voll(G.buffer(.3).buffer(-.3)).intersection(L),'Karte: Reich 206 v. Chr. und Eroberungen bis 8 n. Chr.'+('; Zwischenstufen nach den Erwerbsjahren (Duby S. 220: Nanyue 111, Lelang 108/107 v. Chr.; übrige nach den Ereignisdaten)' if j>-206 else '')+('; bis 30 n. Chr. fortgeschrieben (Annahme)' if e==30 else ''),extra=['cliopatria-2025'] if j>=-127 else None,
        anmerkung='Ordos-Bogen (innerhalb der auf der Karte gezeichneten Mauer) und Hexi-Korridor ergänzt (der Hexi-Korridor zusätzlich nach Cliopatria): Duby lässt den Ordos-Bogen ohne Farbe und färbt den Hexi-Korridor wie das spätere Protektorat; die Kommandanturen dort sind für die Zeit ab 127 bzw. 121 v. Chr. ergänzt.' if j>=-127 else None)
hx=A['d_han','han3'].difference(pix('d_han',[(688,295),(800,295),(800,362),(700,362),(688,345)])).difference(box(94.6,30,110,50))
# --- Kuschan, Xiongnu
add('kusch','p29',127,230,A['p29','kusch'].buffer(.8).buffer(-.8).intersection(L),'Karte ohne Jahr; angesetzt auf die Zeit von Kanischka (um 127) bis zum Vordringen der Sasaniden um 230 n. Chr. (Annahme)')
add('xiong','p29',-60,48,A['p29','xiong'],'Karte ohne Jahr; angesetzt auf die Zeit zwischen dem Han-Protektorat im Tarimbecken (60 v. Chr.) und der Teilung der Xiongnu 48 n. Chr. (Annahme)',anmerkung='Nur die volle Fläche. Die mit den Xianbei und den Han schraffierten Randzonen sind nicht übernommen.')
# --- Einflussgebiete
ein=[]
def e(reich,name,k,g,z): ein.append(dict(reich=reich,name=name,karte=k,zeitraum=z,geometry=mapping(set_precision(unary_union([p for p in teile(g.buffer(0)) if p.area>.02]).simplify(.02),.001))))
e('han','Westliche Regionen','d_han',hx,'Karte: Protektorat 73–94 n. Chr.; für die übrigen Zeiträume derselbe Umriss (Annahme)')
e('parth','Armenien (Einfluss)','b_parth',A['b_parth','arm'],'Karte frühes 2. Jh. n. Chr. (zwischen Rom und Parthern wechselnd); für die übrige Zeit derselbe Umriss (Annahme)')
e('sasan','Armenien (Einfluss)','b_sas',A['b_sasL','arm'],'Karte Mitte 3. Jh. n. Chr. (zwischen beiden Reichen wechselnd); für die übrige Zeit derselbe Umriss (Annahme)')
# --- Rom: Teilung dreier Regionen nach den Erwerbsstufen der Karte
RR={r['name']:shape(r['geometry']).buffer(0) for r in json.load(open(CG+'kuratiert/rom_regionen.json'))['regionen']}
r2,r1,r4=[roh['p24'][n].buffer(-.1).buffer(.1).buffer(.35).buffer(-.35) for n in('r200','r133','r44')]
cis=next(n for n in RR if n.startswith('Gallia cisalpina'));tri=next(n for n in RR if n.startswith('Tripolit'));kyr=next(n for n in RR if 'Kyrenaika' in n); rom=[]
lig=RR[cis].intersection(r1).intersection(box(7,43,10.4,45.25)); alp=RR[cis].difference(r2.union(r1).buffer(.12)).intersection(box(5,45.55,16,48)); alp=unary_union([p for p in teile(alp.buffer(-.05).buffer(.05)) if p.area>.15]).intersection(RR[cis]); lig=unary_union([p for p in teile(lig.buffer(-.05).buffer(.05)) if p.area>.15]).intersection(RR[cis])
kern_t=RR[tri].intersection(r4.union(L.boundary.intersection(box(10,28,20,34)).buffer(.25))); kern_k=RR[kyr].intersection(r4.buffer(.05))
kern_t=max(teile(kern_t.buffer(.1).buffer(-.1)),key=lambda p:p.area).intersection(RR[tri]); kern_k=max(teile(kern_k),key=lambda p:p.area)
def t(reg,liste): rom.append(dict(region=reg,karte='p24',teile=[dict(name=n,von=v,grund=gr,geometry=mapping(set_precision(g.buffer(0).simplify(.01),.001))) for n,v,gr,g in liste]))
t(cis,[(cis,-222,'Reich um 200 v. Chr.; Aufdruck „222/191 v.“',RR[cis].difference(lig).difference(alp)),('Liguria (zu Gallia cisalpina)',-154,'Erwerbung bis 133 v. Chr.; Aufdruck „154 v.“',lig),('Alpentäler nördlich der Poebene (zu Italien)',-15,'auf der Karte erst mit den Erwerbungen bis 14 v. Chr.; Aufdruck „15 v.“',alp)])
t(tri,[(tri,-46,'Küstenstreifen, Erwerbung bis 44 v. Chr.',kern_t),('Tripolitanien (Hinterland)',-20,'Erwerbung bis 14 v. Chr.; Jahr nach dem Aufdruck „20 v.“ im benachbarten Hinterland der Kyrenaika',RR[tri].difference(kern_t))])
t(kyr,[(kyr,-74,'Kernland, Erwerbung bis 44 v. Chr.; Aufdruck „74 v.“',kern_k),('Creta et Cyrenaica (Hinterland und Marmarica)',-20,'Erwerbung bis 14 v. Chr.; Aufdruck „20 v.“',RR[kyr].difference(kern_k))])
for x in rom: print(x['region'],[(y['von'],round(shape(y['geometry']).area,1)) for y in x['teile']])
json.dump({'_hinweis':'Aus gescannten Fachatlanten georeferenzierte Umrisse (Issue #20). karten: Quelle, Seite, Passpunkte, Lagefehler (Auslassprobe je Passpunkt), Kartenfeld. umrisse: Reichsfläche je Zeitraum; „zeitraum“ nennt den Stand der Karte und Annahmen. Innerhalb des Kartenfelds ersetzt der Umriss die Referenz, außerhalb (feld=true) gilt weiter Cliopatria. einfluss: Umrisse für Einflussgebiete. rom_teilung: Aufteilung römischer Regionen nach Erwerbsstufen. Küstenlinie immer aus data/land.json. Erzeugt mit tools/atlas_karten/. Verwendet von reichsabgleich.py und build_reiche.py.',
 'quellen':{P92:{'kurz':'Putzger'},D87:{'kurz':'Duby, Atlas historique'},B16:{'kurz':'Bryce'}},'karten':karten,'umrisse':um,'einfluss':ein,'rom_teilung':rom},open(CG+'kuratiert/atlas_umrisse.json','w'),ensure_ascii=False,indent=0,separators=(',',':'))

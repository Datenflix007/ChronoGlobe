import numpy as np, sys
from scipy.optimize import minimize
from passpunkte import O,K
R=6371.
def laea(lat,lon,la0,lo0):
    la,lo,a,b=map(np.radians,(lat,lon,la0,lo0)); c=np.sin(a)*np.sin(la)+np.cos(a)*np.cos(la)*np.cos(lo-b); k=np.sqrt(2/(1+c))
    return R*k*np.cos(la)*np.sin(lo-b),R*k*(np.cos(a)*np.sin(la)-np.sin(a)*np.cos(la)*np.cos(lo-b))
def laea_inv(x,y,la0,lo0):
    a,b=np.radians(la0),np.radians(lo0); r=np.hypot(x,y)+1e-12; c=2*np.arcsin(np.clip(r/2/R,-1,1))
    la=np.arcsin(np.cos(c)*np.sin(a)+y*np.sin(c)*np.cos(a)/r); lo=b+np.arctan2(x*np.sin(c),r*np.cos(a)*np.cos(c)-y*np.sin(a)*np.sin(c))
    return np.degrees(la),np.degrees(lo)
def T(p,d,s): 
    p=(np.asarray(p,float)-s[0])/s[1]; x,y=p[...,0],p[...,1]
    return np.stack([x**i*y**j for i in range(d+1) for j in range(d+1-i)],-1)
def km(a,b):
    la1,lo1,la2,lo2=map(np.radians,(a[:,0],a[:,1],b[:,0],b[:,1])); return 2*R*np.arcsin(np.sqrt(np.sin((la1-la2)/2)**2+np.cos(la1)*np.cos(la2)*np.sin((lo1-lo2)/2)**2))
class Geo:
    """Pixel -> LAEA-Ebene (Mitte la0,lo0) per Polynom Grad d -> Länge/Breite. LAEA mit freier Mitte + Polynom fängt auch andere Projektionen auf."""
    def __init__(s,px,ll,d,mitte,w=None):
        s.d=d;s.m=mitte;px=np.asarray(px,float);ll=np.asarray(ll,float);s.s=(px.mean(0),px.std()+1e-9)
        X=np.stack(laea(ll[:,0],ll[:,1],*mitte),-1);A=T(px,d,s.s); W=np.ones(len(px)) if w is None else w
        s.C=np.linalg.lstsq(A*W[:,None],X*W[:,None],rcond=None)[0]
    def ll(s,px): 
        X=T(px,s.d,s.s)@s.C; return np.stack(laea_inv(X[...,0],X[...,1],*s.m),-1)
def loo(px,ll,d,m):
    e=[]
    for i in range(len(px)):
        k=np.arange(len(px))!=i; e.append(km(Geo(px[k],ll[k],d,m).ll(px[i:i+1]),ll[i:i+1])[0])
    return np.array(e)
def karte(k):
    b,f,P=K[k]; n=list(P); return n,np.array([P[x] for x in n],float)*f,np.array([O[x] for x in n],float)
if __name__=='__main__':
    for k in K:
        n,px,ll=karte(k); m=tuple(ll.mean(0)); out=[]
        for d in (1,2,3):
            if len(px)<{1:5,2:9,3:18}[d]: continue
            if d==1:
                r=minimize(lambda q:np.median(loo(px,ll,1,q)),m,method='Nelder-Mead',options=dict(maxiter=120)); mm=tuple(r.x)
            else: mm=m
            e=loo(px,ll,d,mm); out.append((d,round(np.median(e)),round(np.sqrt((e**2).mean())),[f'{n[i]}:{e[i]:.0f}' for i in np.argsort(-e)[:5]]))
        print(k,len(px)); [print('   Grad',*o) for o in out]

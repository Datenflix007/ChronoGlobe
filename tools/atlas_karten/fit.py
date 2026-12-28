import numpy as np
from scipy.optimize import minimize
from geo import *
AUS={'p14a':['Hekatompylos'],'p14b':['Hekatompylos'],'d_han':['Dunhuang','Loulan','Miran'],'b_parth':['Praaspa'],'b_sasL':['Praaspa'],'p29':['Merw','Paithan'],'b_sasR':['Taxila']}
GRAD={'p24':2,'b_parth':2}
_c={}
def fit(k):
    if k in _c: return _c[k]
    n,px,ll=karte(k); i=[j for j,x in enumerate(n) if x not in AUS.get(k,[])]; a,b=px[i],ll[i]; d=GRAD.get(k,1); m=tuple(b.mean(0))
    if d==1 and len(i)>7: m=tuple(minimize(lambda q:np.sqrt((loo(a,b,1,q)**2).mean()),m,method='Nelder-Mead',options=dict(maxiter=150)).x)
    e=loo(a,b,d,m); g=Geo(a,b,d,m); g.med=float(np.median(e)); g.rms=float(np.sqrt((e**2).mean())); g.n=len(i); g.k=k; _c[k]=g; return g

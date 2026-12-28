import cv2,json,sys
from pfade import *
from fit import *
from shapely.geometry import shape,box
from scipy.interpolate import RBFInterpolator
L=shape(json.load(open(DATEN+'land.json'))['geometry']).buffer(0)
def rev(g,H,W):
    # numerische Umkehrung: Gitter Pixel->ll, dann glatte Interpolation ll->Pixel
    X,Y=np.meshgrid(np.linspace(-.1*W,1.1*W,28),np.linspace(-.1*H,1.1*H,28)); p=np.stack([X.ravel(),Y.ravel()],-1); q=g.ll(p)
    ok=np.isfinite(q).all(1); return RBFInterpolator(q[ok],p[ok],neighbors=30,kernel='cubic')
def linien(im,g,geom,f,dick=2,maske=None):
    H,W=im.shape[:2]; r=rev(g,H,W); q=g.ll(np.array([[0,0],[W,0],[0,H],[W,H],[W/2,0],[W/2,H]],float))
    b=box(q[:,1].min()-2,max(q[:,0].min()-2,-60),q[:,1].max()+2,q[:,0].max()+2); c=geom.intersection(b).boundary
    for l in getattr(c,'geoms',[c]):
        a=np.array(l.segmentize(.5).coords)
        if len(a)<2: continue
        p=r(a[:,::-1]); 
        if maske: p=p[(p[:,0]>maske[0])&(p[:,0]<maske[1])]
        if len(p)>1: cv2.polylines(im,[np.round(p*8).astype(int)],False,f,dick,cv2.LINE_AA,3)
if __name__=='__main__':
    M={'b_260L':(0,1840),'b_260R':(2090,3827),'b_sasL':(0,1710),'b_sasR':(2010,3741)}
    for k in K:
        g=fit(k); im=cv2.imread(KARTEN+K[k][0]+'.png'); im=cv2.addWeighted(im,.7,np.full_like(im,255),.3,0)
        linien(im,g,L,(0,0,220),2 if im.shape[1]<2300 else 3,M.get(k)); s=1500/im.shape[1]; cv2.imwrite(ARBEIT+'kt_'+k+'.jpg',cv2.resize(im,None,fx=s,fy=s,interpolation=cv2.INTER_AREA)); print(k,g.n,round(g.med),round(g.rms))

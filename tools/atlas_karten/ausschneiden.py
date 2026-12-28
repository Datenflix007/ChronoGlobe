"""Schneidet die Karten aus den gescannten Buchseiten (Dateien k_*.jpg, pdftoppm -r 300) aus."""
import cv2
from pfade import *
S=SEITEN
CCW=cv2.ROTATE_90_COUNTERCLOCKWISE; CW=cv2.ROTATE_90_CLOCKWISE
Z={ # name: (seite, x0,y0,x1,y1, rot)
'p29':('k_putz25',.50,.05,1,.52,None),
'p14a':('k_putz18',.03,.68,.52,1,None),'p14b':('k_putz18',.47,.68,.98,1,None),
'p24':('k_putz23',.0,.05,.51,1,CW),
'p26':('k_putz24',.05,.05,1,1,None),
'd_sas':('k_duby103',0,.35,.47,1,None),
'd_mig':('k_duby114',.20,.15,.75,.85,None),
'd_rep':('k_duby17',.35,.50,.80,.92,None),
'd_aug':('k_duby21',.20,.22,.80,.90,None),
'b_301':('k_bryce128',.03,.08,.49,.92,CW),
'b_281':('k_bryce129',.03,.08,.49,.92,CW),
'b_260':('k_bryce130',.03,.05,.92,.90,None),
'b_parth':('k_bryce142',.03,.08,.45,.90,CW),
'b_sas':('k_bryce147',.03,.05,.90,.92,None),
'h_rom':('k_hawk101',.0,.50,.50,1,None),
'd_han':('k_duby116',0,.40,.47,.98,None)}
if __name__=='__main__':
  for k,(n,x0,y0,x1,y1,r) in Z.items():
    im=cv2.imread(S+n+'.jpg');H,W=im.shape[:2]
    a=im[int(y0*H):int(y1*H),int(x0*W):int(x1*W)]
    if r is not None:a=cv2.rotate(a,r)
    cv2.imwrite(KARTEN+k+'.png',a);print(k,a.shape)

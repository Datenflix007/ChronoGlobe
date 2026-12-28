"""Pfade der Atlas-Digitalisierung. Scans und Zwischenstände liegen nur lokal (rohdaten/ steht in .gitignore)."""
import os
REPO=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),'')
DATEN=os.path.join(REPO,'data','')
KARTEN=os.path.join(REPO,'rohdaten','atlaskarten','karten','')   # Kartenausschnitte (ausschneiden.py)
SEITEN=os.path.join(REPO,'rohdaten','atlaskarten','seiten','')   # Buchseiten als JPEG, 300 dpi
ARBEIT=os.path.join(REPO,'rohdaten','atlaskarten','arbeit','')
for p in (KARTEN,SEITEN,ARBEIT): os.makedirs(p,exist_ok=True)

# -*- coding: utf-8 -*-
"""Startet einen Browsertest mit Wartezeiten für GitHub Actions.

    python tests/ci.py tests/test_session.py [weitere Argumente des Tests]

Die Runner von GitHub haben keine Grafikkarte; der Globus rechnet dort mit SwiftShader und ist um ein Vielfaches
langsamer als lokal. Dieses Skript verlängert deshalb die Wartezeiten von Playwright. Die Tests selbst bleiben gleich
und laufen lokal weiter mit ihren kurzen Zeiten (ohne ci.py)."""
import os, runpy, sys
from playwright.sync_api import Browser, Page

MINDESTENS = 45000   # ms für jedes Warten auf eine Bedingung
PAUSE_MAL = 2.5      # Faktor für feste Pausen

_funktion = Page.wait_for_function
def wait_for_function(self, expression, *a, **kw):
    kw['timeout'] = max(kw.get('timeout') or 0, MINDESTENS)
    return _funktion(self, expression, *a, **kw)
Page.wait_for_function = wait_for_function

_pause = Page.wait_for_timeout
Page.wait_for_timeout = lambda self, ms: _pause(self, ms * PAUSE_MAL)

def _zeiten(x):
    x.set_default_timeout(90000)
    x.set_default_navigation_timeout(180000)
    return x
_kontext, _seite = Browser.new_context, Browser.new_page
Browser.new_context = lambda self, *a, **kw: _zeiten(_kontext(self, *a, **kw))
Browser.new_page = lambda self, *a, **kw: _zeiten(_seite(self, *a, **kw))

test = os.path.abspath(sys.argv[1])
sys.argv = [test] + sys.argv[2:]
sys.path.insert(0, os.path.dirname(test))
runpy.run_path(test, run_name='__main__')

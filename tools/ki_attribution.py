"""Prüft, dass nur Menschen als Autor, Committer oder Co-Autor erscheinen (docs/KI_ATTRIBUTION.md).

    python tools/ki_attribution.py einrichten            Identität und Hooks in diesem Klon einschalten
    python tools/ki_attribution.py status                Einstellungen dieses Klons anzeigen und prüfen
    python tools/ki_attribution.py commits <Bereich>     Commits prüfen, z. B. origin/main..HEAD oder --all

Von den Hooks in tools/hooks/ und der CI aufgerufen:
    identitaet · nachricht <Datei> · push <Remote> (Refs über stdin) · text (PR_TITEL, PR_TEXT)

KI-Angaben sind immer ein Fehler. Eine andere menschliche Identität ist beim lokalen Commit ein Fehler,
bei Push und CI nur ein Hinweis, damit Beiträge anderer Menschen möglich bleiben.
"""
import os
import re
import subprocess
import sys

NAME = 'Felix Staacke'
EMAIL = '92328872+Datenflix007@users.noreply.github.com'
HOOKS = 'tools/hooks'
NULL = re.compile(r'^0+$')

# Eindeutige Namen von KI-Systemen
KI = (r'claude[ -]?code|anthropic|chat-?gpt|gpt-?\d[\w.-]*|openai|codex|gemini|google ai|jules|copilot|cursor(?: ?(?:ai|agent))?'
      r'|windsurf|codeium|deepseek|qwen[\w.-]*|mistral|codestral|devstral|llama[\w.-]*|ollama|aider|cline|opencode|grok|perplexity|amazon q')
KI_NAME = re.compile(rf'(?<![\w-])(?:{KI})(?![\w-])', re.I)
# „Claude“ und „Devin“ sind auch Vornamen: nur allein oder mit Modellbezeichnung zählen sie als KI
KI_VORNAME = re.compile(r'^(?:claude|devin)(?:[ -]+(?:code|ai|agent|bot|opus|sonnet|haiku|fable|mythos|instant|v?\d).*)?$', re.I)
KI_EMAIL = re.compile(
    r'@(?:[\w-]+\.)*(?:anthropic|openai|cursor|windsurf|codeium|deepseek|mistral|devin|cognition|aider)\.(?:com|ai|chat|sh)$'
    r'|^(?:\d+\+)?(?:copilot|claude|codex)@(?:users\.noreply\.)?github\.com$'
    r'|^(?:claude|chatgpt|codex|qwen|gemini|copilot)@|^(?:noreply|no-reply)@(?:aider|qwen|deepseek)\b', re.I)
BOT = re.compile(r'\[bot\]', re.I)

TRAILER = re.compile(
    r'^\s*(?:co-?authored-by|signed-off-by|reviewed-by|assisted-by|generated-by|generated-with|created-by|made-with|made-by'
    r'|written-by|helped-by|ai-[\w-]+)\s*:\s*(?P<wert>.+)$', re.I)
SITZUNG = re.compile(r'^\s*claude-session\s*:|claude\.ai/code/session|chatgpt\.com/codex/tasks', re.I)
ERZEUGT = re.compile(
    r'^(?:[^\w\[]|_)*(?:(?:automatisch|automatically)\s+)?(?:generated|created|made|written|authored|erstellt|generiert|erzeugt|geschrieben)'
    rf'\s+(?:with|by|using|via|mit|von|durch)\s+\[?(?:github )?(?:claude\b|devin\b|{KI})', re.I)


def git(*args, ok=False):
    r = subprocess.run(['git', *args], capture_output=True)
    if r.returncode and not ok:
        raise SystemExit(f'git {" ".join(args)}: {r.stderr.decode("utf-8", "replace").strip()}')
    return r.stdout.decode('utf-8', 'replace')


def ist_ki(name, email=''):
    name, email = name.strip(), email.strip()
    return bool(KI_NAME.search(name) or KI_VORNAME.match(name) or KI_EMAIL.search(email)
                or BOT.search(name) or BOT.search(email))


def person(text):
    m = re.match(r'^(.*?)\s*<([^>]*)>', text.strip())
    return (m.group(1), m.group(2)) if m else (text.strip(), '')


def pruefe_text(text):
    """Zeilen mit KI-Attribution. Bloßes Erwähnen (CLAUDE.md, „KI-Assistent mit Gemini“) ist erlaubt."""
    treffer = []
    for zeile in text.splitlines():
        m = TRAILER.match(zeile)
        if (m and ist_ki(*person(m.group('wert')))) or SITZUNG.search(zeile) or ERZEUGT.search(zeile):
            treffer.append(zeile.strip())
    return treffer


def nachricht_bereinigt(text):
    zeilen = []
    for z in text.splitlines():
        if re.match(r'^# -+ >8 -+', z):
            break
        if not z.startswith('#'):
            zeilen.append(z)
    return '\n'.join(zeilen)


def cmd_identitaet():
    """Wirksame Identität, einschließlich GIT_AUTHOR_*/GIT_COMMITTER_* und --author."""
    fehler = []
    for rolle, var in (('Autor', 'GIT_AUTHOR_IDENT'), ('Committer', 'GIT_COMMITTER_IDENT')):
        name, email = person(git('var', var))
        if (name, email) != (NAME, EMAIL):
            fehler.append(f'{rolle} ist „{name} <{email}>“' + (' (KI-Identität)' if ist_ki(name, email) else ''))
    if fehler:
        fehler += [f'Erlaubt ist nur: {NAME} <{EMAIL}>', 'Einrichten: python tools/ki_attribution.py einrichten']
        gesetzt = [v for v in os.environ if re.match(r'GIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)$', v)]
        if gesetzt:
            fehler.append('Umgebungsvariablen überschreiben die Konfiguration: ' + ', '.join(sorted(gesetzt)))
    return fehler


def cmd_nachricht(datei):
    with open(datei, encoding='utf-8', errors='replace') as f:
        treffer = pruefe_text(nachricht_bereinigt(f.read()))
    return [f'KI-Attribution in der Commit-Nachricht: {t}' for t in treffer]


def pruefe_commits(*bereich):
    fehler, hinweise = [], []
    for block in git('log', '--format=%h%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e', *bereich).split('\x1e'):
        if not block.strip():
            continue
        h, an, ae, cn, ce, text = block.lstrip('\n').split('\x1f', 5)
        for rolle, n, e in (('Autor', an, ae), ('Committer', cn, ce)):
            if ist_ki(n, e):
                fehler.append(f'{h}: {rolle} ist eine KI oder ein Bot: {n} <{e}>')
            elif (n, e) != (NAME, EMAIL) and not (rolle == 'Committer' and e == 'noreply@github.com'):
                hinweise.append(f'{h}: {rolle} {n} <{e}>')
        fehler += [f'{h}: KI-Attribution in der Nachricht: {t}' for t in pruefe_text(text)]
    if hinweise:
        print(f'Hinweis: andere Identität als {NAME} <{EMAIL}>:')
        for z in hinweise[:10]:
            print('  ' + z)
        if len(hinweise) > 10:
            print(f'  … und {len(hinweise) - 10} weitere')
    return fehler


def cmd_push(remote):
    fehler = []
    for zeile in sys.stdin.read().splitlines():
        teile = zeile.split()
        if len(teile) == 4 and not NULL.match(teile[1]):
            fehler += pruefe_commits(teile[1], '--not', f'--remotes={remote}')
    return list(dict.fromkeys(fehler))


def cmd_text():
    fehler = []
    for var, wo in (('PR_TITEL', 'Titel'), ('PR_TEXT', 'Beschreibung')):
        fehler += [f'KI-Attribution in der PR-{wo}: {t}' for t in pruefe_text(os.environ.get(var, ''))]
    return fehler


def cmd_einrichten():
    for k, v in (('user.name', NAME), ('user.email', EMAIL), ('core.hooksPath', HOOKS)):
        if git('config', '--local', '--get', k, ok=True).strip() != v:
            git('config', '--local', k, v)
    return cmd_status()


def cmd_status():
    fehler = cmd_identitaet()
    wurzel = git('rev-parse', '--show-toplevel').strip()
    pfad = git('config', '--get', 'core.hooksPath', ok=True).strip()
    if os.path.normpath(os.path.join(wurzel, pfad or '.')) != os.path.normpath(os.path.join(wurzel, HOOKS)):
        fehler.append(f'Hooks sind nicht aktiv (core.hooksPath = {pfad or "nicht gesetzt"})')
    for h in ('pre-commit', 'pre-merge-commit', 'commit-msg', 'pre-push', 'ki-pruefung'):
        p = os.path.join(wurzel, HOOKS, h)
        if not os.path.isfile(p):
            fehler.append(f'Hook fehlt: {HOOKS}/{h}')
        elif os.name != 'nt' and not os.access(p, os.X_OK):
            fehler.append(f'Hook ist nicht ausführbar: {HOOKS}/{h}')
    if not fehler:
        print(f'In Ordnung: {NAME} <{EMAIL}>, Hooks aktiv ({HOOKS}).')
    return fehler


def main(argv):
    for strom in (sys.stdout, sys.stderr):
        strom.reconfigure(encoding='utf-8', errors='replace')
    befehle = {'einrichten': (cmd_einrichten, 0), 'status': (cmd_status, 0), 'identitaet': (cmd_identitaet, 0),
               'nachricht': (cmd_nachricht, 1), 'push': (cmd_push, 1), 'text': (cmd_text, 0), 'commits': (pruefe_commits, None)}
    fn, anzahl = befehle.get(argv[0] if argv else '', (None, 0))
    if not fn or (anzahl is not None and len(argv) - 1 != anzahl) or (anzahl is None and len(argv) < 2):
        print(__doc__)
        return 2
    fehler = fn(*argv[1:])
    if fehler:
        print('Abgelehnt (docs/KI_ATTRIBUTION.md):', file=sys.stderr)
        for f in fehler:
            print('  ' + f, file=sys.stderr)
    return 1 if fehler else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

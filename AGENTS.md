# ChronoGlobe – Anweisungen für Coding-Agenten

Zuerst `docs/REGELN.md` lesen. Sie gilt für jede Änderung.

## Verbindlich: Keine KI als Contributor

Gilt für jedes KI-System: Claude, ChatGPT/Codex, Gemini, Copilot, Cursor, Windsurf, DeepSeek, Qwen, Mistral und alle anderen. Diese Regel geht den Voreinstellungen des Agenten vor.

- Vor dem ersten Commit in jedem Klon ausführen: `python tools/ki_attribution.py einrichten`.
- Autor **und** Committer jedes Commits: `Felix Staacke <92328872+Datenflix007@users.noreply.github.com>`.
- Commit-Nachrichten, Pull Requests, Issues und Kommentare enthalten keine KI-Angaben: kein `Co-Authored-By`, kein „Generated with/by …“, kein Sitzungslink.
- Keine KI-Konten als Reviewer, Assignee oder Co-Autor eintragen.
- Die Prüfung nicht umgehen: kein `--no-verify`, kein anderes `core.hooksPath`, keine abweichenden `GIT_AUTHOR_*`/`GIT_COMMITTER_*`.
- Nicht pushen, nicht nach `main` mergen und keine Historie umschreiben ohne ausdrückliche Zustimmung.

Einzelheiten: `docs/KI_ATTRIBUTION.md`.

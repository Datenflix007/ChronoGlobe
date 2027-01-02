# Keine KI als Contributor

Autor, Committer oder Co-Autor ist immer ein Mensch. KI-Systeme sind Werkzeuge und erscheinen weder in der Commit-Historie noch in Pull Requests oder in der Contributor-Liste auf GitHub. Das gilt für jedes KI-System, auch für hier nicht genannte.

## Identität

| | |
|---|---|
| Name | `Felix Staacke` |
| E-Mail | `92328872+Datenflix007@users.noreply.github.com` |

Beides gilt für Autor und Committer. Commits über die GitHub-Oberfläche (Merge-Knopf) tragen als Committer `GitHub <noreply@github.com>`; das ist zulässig.

## Einrichten (einmal pro Klon)

```
python tools/ki_attribution.py einrichten
python tools/ki_attribution.py status
```

Setzt `user.name`, `user.email` und `core.hooksPath` nur in diesem Repository. Git überträgt diese Einstellungen nicht beim Klonen: Nach jedem Klonen einmal von Hand ausführen, auch in Cloud-Sitzungen. Das Repository enthält bewusst keine Dateien für einzelne KI-Werkzeuge (kein `.claude/`, `CLAUDE.md`, `AGENTS.md`; `.gitignore` hält sie draußen).

## Was geprüft wird

| Stelle | Prüfung | Umgehbar? |
|---|---|---|
| `pre-commit`, `pre-merge-commit` | wirksame Identität, auch aus `GIT_AUTHOR_*`, `GIT_COMMITTER_*` und `--author` | mit `--no-verify` |
| `commit-msg` | KI-Co-Autoren, „Generated with …“, Sitzungslinks | mit `--no-verify` |
| `pre-push` | alle noch nicht veröffentlichten Commits | mit `--no-verify` oder anderem `core.hooksPath` |
| CI „Keine KI als Contributor“ | neue Commits, Titel und Beschreibung des Pull Requests | nein, meldet aber erst nach dem Push |

- Bloßes Erwähnen ist erlaubt, etwa `CLAUDE.md` oder „KI-Assistent mit Gemini“. Abgelehnt werden nur Angaben zur Urheberschaft.
- Andere Menschen dürfen beitragen: `pre-push` und CI melden ihre Identität nur als Hinweis. Der lokale `pre-commit` lässt dagegen nur die Identität oben zu.
- Die CI verhindert einen Merge erst, wenn `attribution` in den GitHub-Einstellungen für `main` als erforderliche Prüfung eingetragen ist (Settings → Rules).
- Issues, Kommentare, Reviewer und Assignees prüft niemand automatisch.

## Einstellungen der Coding-Agenten

Die Hooks gelten für jeden Agenten, der `git commit` verwendet. Zusätzlich die Voreinstellung des Agenten abschalten:

| Agent | Einstellung |
|---|---|
| Claude Code | `attribution` in `~/.claude/settings.json` auf dem eigenen Rechner: `"commit": ""`, `"pr": ""`, `"sessionUrl": false` |
| Codex CLI | `~/.codex/config.toml`: `commit_attribution = ""` |
| VS Code / GitHub Copilot | Einstellung `"git.addAICoAuthor": "off"` |
| Cursor | Settings → Git & Pull Requests: Commit Attribution und PR Attribution aus; CLI: `attribution.attributeCommitsToAgent` und `attribution.attributePRsToAgent` auf `false` in `~/.cursor/cli-config.json` |
| Gemini, Windsurf, Qwen, DeepSeek, Mistral, lokale Agenten | keine geprüfte Einstellung bekannt: diese Regeln im Auftrag mitgeben, Hooks einschalten |

Stand: Januar 2027. Namen und Wirkung der Einstellungen ändern sich; maßgeblich sind die Hooks. Cloud-Agenten, die selbst auf GitHub committen (z. B. Copilot Coding Agent, Cursor Cloud Agents), verwenden eigene Konten und sind für dieses Repository nicht geeignet.

## Wenn eine Prüfung anschlägt

- Falsche Identität: `einrichten` ausführen; gesetzte `GIT_AUTHOR_*`/`GIT_COMMITTER_*` entfernen. Letzter, noch nicht gepushter Commit: `git commit --amend --reset-author --no-edit`.
- KI-Zeile in der Nachricht: Zeile entfernen und erneut committen.
- Bereits veröffentlichte Commits nicht ohne Zustimmung umschreiben.

## `.mailmap`

Bewusst nicht vorhanden. Sie vereinheitlicht nur die Anzeige in `git log` und `git shortlog`, verhindert keine KI-Identität, und die bisherigen Adressen sind auf GitHub bereits demselben Konto zugeordnet.

---
name: capture-tangent-as-bead
description: Use when the user drops a tangential feature idea or follow-on work mid-session ("Add a task for X - <details>") instead of asking to build it now - capture it as a bead and keep working on the current task, don't switch focus.
---

# Capture Tangent as Bead

The user externalizes new ideas as tasks rather than scope-creeping the work in progress. Capture in full, then keep going.

## Steps

1. Do not start implementing the idea now, and do not stop the current task.
2. Create the bead with the user's detail **verbatim** - do not summarize away the reasoning or the approach they described. Their messages are often multi-paragraph with real design notes; preserve them.

   ```bash
   bd create "<short title>" -l <app|repo> -p 2 -d "<user's words verbatim>"
   ```

   Label with the app name, or `repo` for cross-cutting work. Default priority P2 unless the user states otherwise. For long text, write it to a temp file and pass `--body-file <path>` instead of `-d`.
3. Report the new bead id and title in one line, then return to what you were doing.

## Notes

Originally a Taskmaster skill, forged by Lore from ~7 sessions in genart-monorepo (2026-01-25 to 2026-05-07, duo-chrome and aggressive-text-waves). Rewritten for beads 2026-12-11; to be promoted to dot-files as a global skill.

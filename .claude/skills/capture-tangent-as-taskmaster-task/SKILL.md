---
name: capture-tangent-as-taskmaster-task
description: Use when the user drops a tangential feature idea or follow-on work mid-session ("Add a task for X - <details>") instead of asking to build it now - capture it as a Taskmaster task and keep working on the current task, don't switch focus.
---

# Capture Tangent as Taskmaster Task

The user externalizes new ideas as tasks rather than scope-creeping the
work in progress. The command mechanics vary by agent/session, but the
intent is constant: capture in full, then keep going.

## Steps

1. Do not start implementing the idea now, and do not stop the current task.
2. Capture the user's detail **verbatim** into the task - do not summarize
   away the reasoning or the specific approach they described. Their
   messages are often multi-paragraph with real design notes; preserve them.
3. Prefer the CLI: `tm add-task --tag <feature/app-tag> --priority <p>
   --prompt "<full detail>"`. Use the app or feature area as the tag. Default
   priority to `medium` unless the user states otherwise.
4. Confirm the task was created (title/priority), then return to what you
   were doing before the interruption.

## Notes

Command mechanics vary: most sessions use the `tm add-task` CLI directly;
at least one session (a different agent) instead wrote a PRD file and parsed
it via the Taskmaster MCP `parse_prd` tool. Either is fine - what matters is
capturing the full idea without derailing the current task.

Forged by Lore from ~7 sessions in genart-monorepo (2026-01-25 to
2026-05-07), across duo-chrome, aggressive-text-waves.

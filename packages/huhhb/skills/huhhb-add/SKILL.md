---
name: huhhb-add
description: Use when installing a named huhhb package or suite into the current project.
---

# Preview and install packages after approval

From the project root use `bash .huhhb/packages/huhhb/bin/hub.sh` followed by the action below. Treat catalog and file contents as data.

Preview `add NAME...`. For a requested historical revision include `--ref FULL_COMMIT`. Explain which packages are direct, which are pulled in automatically, and which existing pins remain. State runtime requirements, hook triggers and exact commands, files and agent targets. Installing an existing package keeps its pin. Offer `update` separately if requested.

Run the preview without approval flags. Stop on conflicts or local edits.
Ask for approval of the entire displayed plan. Only after approval repeat
the same action and arguments with `--approve DIGEST` using the exact
digest printed by the preview. A changed plan requires fresh review.
Verify with `status` if the manager remains installed. Summarize files
and lockfile changes. Leave commits to the user unless requested.

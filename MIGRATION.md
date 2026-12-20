# Moving from the v1 marketplace to Hub v2

V1 installs a plugin that may affect several projects. V2 installs the
manager in the agent and selected packages inside each repository. The two
systems can register overlapping hooks.

**Before uninstalling**, check the v2 catalog for packages you rely on.
V2 retires the legacy MemPalace skills (`memory`, `memory-mine`,
`memory-search` and `memory-status`), the Caveman family including Cavecrew, and the ten Superpowers skills.
Existing installations and stored data
remain untouched. The welcome tour and skill
list are documents. Test your selection in an isolated project first.

1. Run `claude plugin list` and `claude plugin marketplace list`. Record the
   plugin ID, scope and any local customizations. Back up settings and data.
2. Once ready, remove the old plugin and marketplace from the recorded scope.
   For a user installation with the default names, run

   ```bash
   claude plugin uninstall huhhb@huhhb --scope user --keep-data
   claude plugin marketplace remove huhhb --scope user
   ```

   Substitute `project` or `local` only where that installation exists.
3. Check user and project settings for manually copied v1 hooks, old plugin
   paths or duplicate skills. Remove only confirmed v1 entries. Preserve
   unrelated settings, custom skills and memory data. Restart Claude Code.
4. Install the [v2 management plugin](WALKTHROUGH.md) in your agent.
   Use `/huhhb-add NAME` for each selection. Review the
   automatic commands and dependencies before approval.
5. Run `/huhhb-status`, reload the agents and check discovery and registration.
   Commit the files and lockfile together.

## Updating an early v2 checkout

Keep `.huhhb/manifest.lock`. Use `/huhhb-status` to check installed packages and local edits. If the project contains the old manager package,
use the new plugin’s `/huhhb-remove huhhb` to preview removing only the
project-local package. Check the plan before approving. The marketplace plugin stays
available.

If you installed Evolve before the package restructuring, run
`/huhhb-update evolve evolve-skills`. The field promotion report changed to
`usage.ts report`. Updating the suite alone retains member pins. To refresh
all six members, explicitly name them. Only include installed packages.

## Moving from individual Pstack or Emil skills

Existing pinned installs stay in place. Run `/huhhb-status` and preserve
any local edits before changing packages. For each product, remove its
previously requested packages using `/huhhb-remove NAME`. Start with
dependents (for example, remove `ketchup-video` before `ketchup` and
`bro`). Review the cleanup plan and repeat for remaining direct pins.
Installing the new product while old copies remain can cause path conflicts.

Use `/huhhb-add pstack` or `/huhhb-add emil-design` and review the entire
product before approval. Skill names and invocation paths remain the same.
Run `/huhhb-status` to verify one pin per installed product. Commit the
removals and replacement together. For the previous split catalog use
revision `ff33c81d460ad5d2cc5674107b730106ee27495d`.

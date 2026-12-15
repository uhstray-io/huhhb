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
   Ask it to add the packages you selected to each project. Review the
   automatic commands and dependencies before approval.
5. Ask for status, reload the agents and check discovery and registration.
   Commit the files and lockfile together.

## Updating an early v2 checkout

Keep `.huhhb/manifest.lock`. Ask the new plugin to check installed packages
and show local edits. If the project contains the old manager package,
ask the new plugin to preview removing only the project-local `huhhb`
package. Check the plan before approving. The marketplace plugin stays
available.

If you installed Evolve before the package restructuring, ask to update
`evolve` and `evolve-skills` together. The field promotion report changed to
`usage.ts report`. Updating the suite alone retains member pins. To refresh
all six members, explicitly name them. Only include installed packages.

# Moving from the v1 marketplace to Hub v2

V1 installs a plugin that may affect several projects. V2 installs the
management skill and selected packages inside each repository. The two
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
4. Follow the [Bash setup](docs/hub-v2.md) in each project. Review the
   package selection and automatic commands before approving installation.
5. Verify `status`, reload each agent, and check skill discovery and hook
   registration. Commit the installed files and lockfile with the project.

To undo a trial, remove its packages through the manager, removing `huhhb`
last. For a committed migration, review and revert the migration commit
if appropriate. The v2 manager never uninstalls v1 on your behalf.

## Updating an early v2 checkout

If the project already has `.huhhb/manifest.lock`, keep it. Run
`bash .huhhb/packages/huhhb/bin/hub.sh status` and review any local changes.
Package paths inside the hub moved. The project paths stay the same.

For early Evolve users, the field promotion command has been replaced by
`usage.ts report`. Update `evolve` and `evolve-skills` together if both are
installed. Updating the suite alone keeps dependency pins. To refresh all
six skills in an existing complete suite, point `HUHHB_SOURCE` at the
updated checkout or use a published snapshot and review the plan.

```bash
bash .huhhb/packages/huhhb/bin/hub.sh update evolve evolve-distill evolve-map \
  evolve-review evolve-skills evolve-status --prompt
bash .huhhb/packages/huhhb/bin/hub.sh status
```

Only include installed packages. Review changes to hooks and settings
before approving. Commit the updated files and lockfile together.

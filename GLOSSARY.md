# Hub terminology

| Term | Meaning |
| --- | --- |
| Hub | This repository and its catalog of available packages. |
| Skill | An individually invocable capability defined by a `SKILL.md`, such as `bro`. |
| Package | One versioned unit of installation, update and removal. For example, `pstack` contains `bro`, `how` and `why`. |
| Suite | A package grouping dependencies, such as `evolve-suite`. |
| Manifest | A package's declaration of origin, dependencies, files and automation. |
| Catalog | The generated index of all manifests and payload digests. |
| Lockfile | The project's `.huhhb/manifest.lock` with pins, file hashes, ownership and settings information. |
| Pin | The Hub snapshot selected for an installed package in the project lockfile. |
| Upstream revision | The original repository commit recorded in an imported product’s source row. |
| Direct install | A package explicitly requested by the user. |
| Hook | A command registered to run at a specific agent event. |

# Hub terminology

| Term | Meaning |
| --- | --- |
| Hub | This repository and its catalog of available packages. |
| Package | One independently versioned unit of installation, update and removal. |
| Suite | A package grouping dependencies, such as `evolve-suite`. |
| Manifest | A package's declaration of origin, dependencies, files and automation. |
| Catalog | The generated index of all manifests and payload digests. |
| Lockfile | The project's `.huhhb/manifest.lock` with pins, file hashes, ownership and settings information. |
| Pin | The exact snapshot selected for an installed package. |
| Direct install | A package explicitly requested by the user. |
| Hook | A command registered to run at a specific agent event. |

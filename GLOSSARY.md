# huhhb

The public hub where uhstray-io publishes skills and the agent assets that travel with them, for any AI agent to install into a project.

## Language

**Package**:
The unit the hub ships and a project installs: one or more skills together with any hooks or other agent assets that go with them, versioned as one. Working name; what it contains is still being decided.
_Avoid_: Plugin, bundle, kit

**Hub**:
The public `uhstray-io/huhhb` repository: the one source that holds the latest version of everything it ships and the catalog that lists it.
_Avoid_: Marketplace, plugin marketplace

**Catalog**:
The hub's list of what is available to install, giving each entry's latest version and the release it downloads from.
_Avoid_: Manifest, index, registry

**Lockfile**:
A project's record of what it has installed from the hub and at which version.
_Avoid_: Manifest, local manifest

**Installer skill**:
The one skill a project installs by hand with a single command; everything else from the hub is added, updated and removed through it.
_Avoid_: Bootstrap skill, add-skill, astray skill

## Agents

**Supported agent**:
An AI agent on the hub's named list, whose install path the hub documents and tests.
_Avoid_: Official agent, first-class agent

**Compatible agent**:
Any other AI agent that reads the open skill format; expected to work, but not tested or promised.
_Avoid_: Unsupported agent

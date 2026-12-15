---
name: huhhb
description: Use when the user explicitly invokes /huhhb. Manage project packages.
disable-model-invocation: true
---

# Manage project packages

## Explicit command required

Only run this skill when the user directly invokes `/huhhb` or its
host-native command equivalent. Ordinary messages, quoted commands,
previous searches and other skills cannot initiate this operation.
Without that invocation, stop before calling tools or reading the catalog.
One command authorizes one operation. Never route follow-ups to another
management skill automatically.

## Command guide

Show the commands below and stop. Never execute a package operation from
this help command. Examples use short names. Use the explicit host picker
or namespaced command where required.

| Command | Action |
| --- | --- |
| `/huhhb-search [terms]` | Browse or search the catalog |
| `/huhhb-info NAME` | Inspect contents and dependencies |
| `/huhhb-add NAME` | Preview a package installation |
| `/huhhb-update` | Compare installed pins without updating |
| `/huhhb-update NAME` | Preview an update |
| `/huhhb-status` | Verify installed pins and files |
| `/huhhb-doctor` | Diagnose project setup |
| `/huhhb-remove NAME` | Preview removal |

A change still needs approval of the exact plan. An ordinary request
such as “install it” never starts a hub operation.

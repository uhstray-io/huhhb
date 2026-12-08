# Licensing and attribution for redistributing third-party skills

> Not legal advice. This is factual research from license texts and published documentation, gathered on 2026-12-07 for GitHub issue #84. Where a fact needs a legal reading, it is marked as an interpretation or listed under Unverified.

## Question

The hub will copy third-party skills (Markdown `SKILL.md` files, small scripts, other assets) from other public GitHub repositories, keep them in sync with upstream, and ship them as release assets that users commit into their own repositories. The hub does not modify these skills as a rule, but may repackage them (for example, by adding a metadata file). The ticket asks:

1. What do MIT, Apache-2.0, BSD-2/3-Clause, ISC, CC-BY-4.0, CC-BY-SA-4.0, CC0 and the Unlicense require of a redistributor? What has to travel with the copied files, and does repackaging or adding a metadata file count as a modification that must be stated?
2. What applies when a repository has no license, when a skills folder has a different license from the repository root, or when files carry their own license headers?
3. How do existing skill collections and established analogues (SPDX, REUSE, Go vendoring, Debian, GitHub's licensee) record provenance?
4. What is the minimum set of files and metadata each third-party package needs so that the user, whose repository ends up holding the files, stays compliant?

## Short answer

- **All the attribution licenses require the notice to travel inside the copy.** MIT, ISC, BSD-2 and BSD-3 require the copyright notice and the license text in every copy. Apache-2.0 also requires a copy of the license, the retained file notices, and the attribution notices from any upstream `NOTICE` file. CC-BY and CC-BY-SA require the creator's name, the copyright notice, a license notice, a warranty-disclaimer notice and a link to the material. CC0 and the Unlicense require nothing ([MIT](https://opensource.org/license/mit), [Apache-2.0 §4](https://www.apache.org/licenses/LICENSE-2.0.txt), [CC-BY-4.0 §3(a)](https://creativecommons.org/licenses/by/4.0/legalcode.txt), [CC0 §2–4](https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt)).
- **A short identifier or a link is not a substitute for the license text** in the MIT, BSD, ISC and Apache texts, because they require the notice itself (or a copy of the license) in the copies. Only the CC 4.0 licenses explicitly allow a URI or hyperlink "in any reasonable manner" ([CC-BY-4.0 §3(a)(2)](https://creativecommons.org/licenses/by/4.0/legalcode.txt)). The maintainers of licensee make the same point about package-manifest `license` fields ([licensee docs](https://github.com/licensee/licensee/blob/f04714ed836bab2b84a71d1e993478bac31632c3/docs/what-we-look-at.md)).
- **Only Apache-2.0 and the CC licenses impose a duty to state changes.** Apache-2.0 §4(b) applies to "any modified files". CC 4.0 §3(a)(1)(B) requires you to "indicate if You modified the Licensed Material". MIT, BSD and ISC have no change-notice clause. Copying files byte-for-byte and adding a *separate* metadata file leaves no upstream file modified. Whether that addition creates a "Derivative Work" or "Adapted Material" is an interpretation, not settled by the texts (see Unverified). Editing an upstream `SKILL.md`, for example to inject frontmatter, would make it a modified file.
- **No license means no redistribution right.** GitHub's docs say that without a license "no one may reproduce, distribute, or create derivative works from your work" ([GitHub Docs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)). The Terms of Service grant other users only a license to use and "reproduce (by forking) Your Content through the Service as permitted by GitHub's functionality" ([ToS D.5](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)). That grant does not cover copying into release assets or into users' repositories.
- **The license must be determined per skill folder, not per repository.** `anthropics/skills` and `openai/skills` have no root license (GitHub's license API returns 404 or `null` for them) and keep a `LICENSE.txt` in each skill folder. `github/awesome-copilot` has an MIT root but some skills ship under Apache-2.0. `openai/skills` includes skills under the proprietary "Figma Developer Terms" (sources in §2).
- **Upstream `LICENSE` and `NOTICE` files often sit outside the skill folder,** usually at the repository root. The copy therefore has to pull them in. Go's `go mod vendor` does exactly this: it copies `LICENSE*`, `NOTICE*`, `COPYING*` and similar files from parent directories up to the module root ([vendor.go](https://github.com/golang/go/blob/1ba1e9af9b93fc524db24477024219782f9f8822/src/cmd/go/internal/modcmd/vendor.go#L405-L422)).
- **Provenance records converge on the same few fields:** source repository URL, path inside the repository, a ref and a pinned commit SHA, a license (SPDX id), and a content hash or modification note. Examples include the `skills-lock.json` of `vercel-labs/skills`, `plugins/external.json` in `github/awesome-copilot`, the Claude Code `git-subdir` source, Chromium's `README.chromium`, and the SPDX `PackageDownloadLocation` format `git+https://…@<sha>#<subpath>`. Among the skill provenance records checked, only `awesome-copilot`'s catalog carries a license field.
- **REUSE does not fit self-contained packages well.** REUSE requires every license text in a single root `LICENSES/` directory ([REUSE 3.3](https://reuse.software/spec-3.3/)). Packages dropped into a user's repository are self-contained directories. `REUSE.toml` itself, however, may live in any subdirectory.

## Findings

### 1. What each license requires of a redistributor

#### Requirements table

| License (SPDX id) | Operative condition (verbatim or close) | Must travel with the copied files | Change notice required? | Share-alike? |
|---|---|---|---|---|
| MIT (`MIT`) | "The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software." ([OSI](https://opensource.org/license/mit), [SPDX text](https://github.com/spdx/license-list-data/blob/main/text/MIT.txt)) | The full license text, including its copyright line | No clause | No |
| BSD-2-Clause (`BSD-2-Clause`) | "Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer." ([OSI](https://opensource.org/license/bsd-2-clause)) | Copyright notice, conditions and disclaimer (in practice, the whole license file) | No clause | No |
| BSD-3-Clause (`BSD-3-Clause`) | Same retention clause, plus clause 3: "Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission." ([OSI](https://opensource.org/license/bsd-3-clause)) | As BSD-2. Also, do not use upstream names to endorse the hub | No clause | No |
| ISC (`ISC`) | "…provided that the above copyright notice and this permission notice appear in all copies." ([OSI](https://opensource.org/license/isc-license-txt), [SPDX text](https://github.com/spdx/license-list-data/blob/main/text/ISC.txt)) | The full license text, including its copyright line | No clause | No |
| Apache-2.0 (`Apache-2.0`) | §4(a) "give any other recipients … a copy of this License"; §4(b) "cause any modified files to carry prominent notices stating that You changed the files"; §4(c) "retain, in the Source form of any Derivative Works … all copyright, patent, trademark, and attribution notices"; §4(d) if the Work includes a "NOTICE" text file, include "a readable copy of the attribution notices contained within such NOTICE file" ([license text](https://www.apache.org/licenses/LICENSE-2.0.txt)) | A copy of the license, any upstream `NOTICE` content, and the file headers left intact | **Yes, for modified files** | No. You "may provide additional or different license terms" for your own modifications (§4, final paragraph) |
| CC-BY-4.0 (`CC-BY-4.0`) | §3(a)(1): retain the creator's identification, the copyright notice, a notice referring to the license, a notice referring to the warranty disclaimer, and a URI to the material; "indicate if You modified the Licensed Material and retain an indication of any previous modifications"; include "the text of, or the URI or hyperlink to, this Public License" ([legal code](https://creativecommons.org/licenses/by/4.0/legalcode.txt)) | The five attribution items, plus the license text or URL. §3(a)(2) allows "any reasonable manner", including a URI to "a resource that includes the required information" | **Yes, "indicate if You modified"**. The CC FAQ says "It is not necessary to note trivial alterations" ([FAQ](https://creativecommons.org/faq/)) | No |
| CC-BY-SA-4.0 (`CC-BY-SA-4.0`) | Same §3(a) as BY. §3(b) applies only "if You Share Adapted Material You produce": the adapter's license must be a CC license "with the same License Elements, this version or later, or a BY-SA Compatible License" ([legal code](https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt)) | Same as CC-BY | **Yes** (same as BY) | **Only for adaptations.** Verbatim copies need only the §3(a) items |
| CC0-1.0 (`CC0-1.0`) | Waiver of all copyright and related rights (§2), with a fallback license if the waiver fails (§3). §4(a): "No trademark or patent rights held by Affirmer are waived, abandoned, surrendered, licensed or otherwise affected" ([legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt)) | Nothing required | No | No |
| Unlicense (`Unlicense`) | "Anyone is free to copy, modify, publish, use, compile, sell, or distribute this software … for any purpose" and the authors "dedicate any and all copyright interest in the software to the public domain" ([UNLICENSE](https://unlicense.org/UNLICENSE)) | Nothing required | No | No |

All nine identifiers exist in the SPDX License List, release dated 2026-11-25. In that list, `CC-BY-4.0`, `CC-BY-SA-4.0` and `CC0-1.0` are not OSI-approved and the other six are ([license-list-data `json/licenses.json`](https://github.com/spdx/license-list-data)). Creative Commons itself says "We recommend against using Creative Commons licenses for software" but allows them for documentation, and it calls CC0 "acceptable for software" ([CC FAQ](https://creativecommons.org/faq/)). A skill's prose may therefore carry a CC license while its scripts carry a software license.

#### Apache-2.0 `NOTICE` details

- §4(d) is worded for "any Derivative Works that You distribute". It says the NOTICE attributions go "within a NOTICE text file distributed as part of the Derivative Works; within the Source form or documentation …; or, within a display generated by the Derivative Works". It also says that "The contents of the NOTICE file are for informational purposes only and do not modify the License" ([license text](https://www.apache.org/licenses/LICENSE-2.0.txt)).
- The ASF's own release policy for bundling an Apache-2.0 dependency, even an unmodified one, says: "If the dependency supplies a NOTICE file, its contents must be analyzed and the relevant portions bubbled up into the top-level NOTICE file." For bundled MIT or BSD dependencies, it says to "add a pointer to the dependency's license within the distribution", and that "there is no need to modify NOTICE" ([ASF licensing how-to](https://infra.apache.org/licensing-howto.html)). This is ASF policy for its own releases, not a general legal ruling.
- Apache-2.0 defines "Derivative Works" as a work that "represent[s], as a whole, an original work of authorship", and says that "Derivative Works shall not include works that remain separable from, or merely link (or bind by name) to the interfaces of, the Work" (§1, [license text](https://www.apache.org/licenses/LICENSE-2.0.txt)).

#### Does repackaging or adding a metadata file count as a modification?

What the texts say directly:

- **MIT, BSD and ISC** contain no condition about stating changes. Their only conditions are retaining the notice (and, for BSD-3, not endorsing with upstream names). Whether a file counts as modified has no effect on what they require (sources in the table).
- **Apache-2.0 §4(b)** attaches the duty to "any modified files". An upstream file copied byte-for-byte is not a modified file. A new file the hub writes, such as a metadata file, is the hub's own work. Under the final paragraph of §4, "You may add Your own copyright statement to Your modifications and may provide additional or different license terms" for them ([license text](https://www.apache.org/licenses/LICENSE-2.0.txt)).
- **CC 4.0 §2(a)(4)** authorizes use "in all media and formats" and the "technical modifications necessary to do so", and says "simply making modifications authorized by this Section 2(a)(4) never produces Adapted Material" ([CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/legalcode.txt)). On collections, the CC FAQ says: "You may choose a license for the collection, however this does not change the license applicable to the original material" ([CC FAQ](https://creativecommons.org/faq/)).
- **Some tools do edit `SKILL.md`.** In the `vercel-labs/skills` installer, a source comment notes that its "Eve" target "rewrites SKILL.md frontmatter on install" ([local.ts L73](https://github.com/vercel-labs/skills/blob/fc1cc73bceaeba2ffa1d1d8f8a0096663f504c6b/src/lock/local.ts#L73)). If the hub wrote provenance into upstream frontmatter, that file would become a modified file under Apache-2.0 §4(b) and CC §3(a)(1)(B).
- **Chromium's convention** (project policy, not law): in `README.chromium`, "Files required for Chromium tooling integration don't count as local modifications. Examples include: BUILD.gn, OWNERS file, DIR_METADATA, LICENSE, README.chromium" ([README.chromium.template](https://chromium.googlesource.com/chromium/src/+/main/third_party/README.chromium.template)).

Interpretation, not confirmed at an authoritative source: a separate metadata file placed beside unmodified upstream files does not modify those files, so Apache-2.0 §4(b) and CC §3(a)(1)(B) have nothing to report. Packaging into an archive is a change of format or medium. See Unverified.

### 2. No license, sub-folder licenses, and per-file headers

#### No license

- GitHub Docs: "without a license, the default copyright laws apply, meaning that you retain all rights to your source code and no one may reproduce, distribute, or create derivative works from your work." The same page says that under the Terms of Service, "other users of GitHub.com have the right to view and fork your repository" ([Licensing a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)).
- **GitHub ToS §D.5** (effective date April 27, 2026): "By making a repository public, you grant other Users a nonexclusive, worldwide license to use, display, perform and reproduce (by forking) Your Content through the Service as permitted by GitHub's functionality. You may grant additional rights by adopting a license." ([ToS source](https://raw.githubusercontent.com/github/docs/main/content/site-policy/github-terms/github-terms-of-service.md), [rendered](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)). The earlier wording, before the [2026-04-27 update](https://github.com/github/docs/commit/301baf10d6e9), was "to reproduce Your Content solely on GitHub as permitted through GitHub's functionality (for example, through forking)" ([previous version](https://github.com/github/docs/blob/836fb8f1a60d620e10a8f2a1311e3c2eb24ba06a/content/site-policy/github-terms/github-terms-of-service.md)). Both versions limit the grant to the GitHub Service and its functionality.
- **ToS §D.3:** "If you post Content you did not create, you are responsible for ensuring you have the right to post it and for complying with any applicable licenses." This applies both to the hub repository and to each user's repository ([ToS](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)).
- **choosealicense.com** says that without a license the author holds "exclusive copyright by default", and that being allowed to "view and fork the code … does not imply that you are permitted to use, modify, or share the software for any purpose". Its first suggested option is to "Ask the maintainers nicely to add a license." ([No license](https://choosealicense.com/no-permission/)).
- Interpretation: copying an unlicensed skill into the hub, into a release asset, or into a user's repository is not "forking … through the Service". The ToS grant therefore does not authorize it.

#### Sub-folder license different from the root

- **No root license, licenses per skill.** `anthropics/skills` has no root `LICENSE`. Every skill folder holds a `LICENSE.txt`, and `SKILL.md` frontmatter points to it (`license: Complete terms in LICENSE.txt`). Third-party code is listed in a root `THIRD_PARTY_NOTICES.md` ([tree](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills), [docx/SKILL.md L4](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/docx/SKILL.md#L4), [THIRD_PARTY_NOTICES.md](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/THIRD_PARTY_NOTICES.md)). `gh api repos/anthropics/skills/license` returned HTTP 404 on 2026-12-07.
- **Per-skill licenses, some not open source.** The `openai/skills` README says: "The license of an individual skill can be found directly inside the skill's directory inside the `LICENSE.txt` file" ([README L41-L43](https://github.com/openai/skills/blob/49f948faa9258a0c61caceaf225e179651397431/README.md#L41-L43)). The repository's `license` field is `null`, and `gh api repos/openai/skills/license` returned HTTP 404 on 2026-12-07. Two of three sampled skill licenses (`cloudflare-deploy`, `gh-fix-ci`) are Apache-2.0. `skills/.curated/figma-use/LICENSE.TXT`, however, says use "is governed by the Figma Developer Terms", which is not an open license ([LICENSE.TXT](https://github.com/openai/skills/blob/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/figma-use/LICENSE.TXT)).
- **Root MIT, sub-folder Apache.** `github/awesome-copilot` has an MIT root license, but `skills/quality-playbook/LICENSE.txt` is Apache-2.0 ([LICENSE.txt](https://github.com/github/awesome-copilot/blob/a0468c8ac241c48387e5cd3048d211755c798fa9/skills/quality-playbook/LICENSE.txt)).
- **GitHub's detection only looks at the top level.** Licensee scores "files in the project's root" and the top-level `LICENSES/` directory. "If the project has multiple license matches … Licensee won't return a license." It does not read README statements by default and does not parse per-file headers ([licensee docs](https://github.com/licensee/licensee/blob/f04714ed836bab2b84a71d1e993478bac31632c3/docs/what-we-look-at.md)). GitHub Docs advise: "simplify your LICENSE file and note the complexity somewhere else, such as your repository's README file" ([Licensing a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)). The REST endpoint "returns the contents of the repository's license file, if one is detected". It takes `ref` but has no path parameter ([REST: licenses](https://docs.github.com/en/rest/licenses/licenses#get-the-license-for-a-repository)).
- **Conventions for resolving overlaps** (these are conventions, not law):
  - REUSE's default precedence, `closest`, uses the information inside the file first, then the nearest `REUSE.toml` ([REUSE 3.3](https://reuse.software/spec-3.3/)).
  - Debian: "The last stanza that matches a particular file applies to it" ([copyright-format 1.0](https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/)).
  - Chromium: "Multiple licenses apply when there are dependencies bundled together, or different parts have different restrictions, these are inherently 'and'" ([adding_to_third_party.md](https://chromium.googlesource.com/chromium/src/+/main/docs/adding_to_third_party.md)).
- **ToS §D.6:** "Whenever you add Content to a repository containing notice of a license, you license that Content under the same terms, and you agree that you have the right to license that Content under those terms" ([ToS](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)). The hub's root `LICENSE` is MIT (local file at commit `3dd8b6b`). Interpretation: third-party content added under a different license needs an explicit per-package license notice so the root MIT notice is not read as covering it.

#### Per-file headers

- Apache-2.0 §4(c) requires keeping "all copyright, patent, trademark, and attribution notices from the Source form of the Work". MIT, BSD and ISC require the notice in "all copies" (texts above). Copying files byte-for-byte keeps the headers.
- The SPDX `SPDX-License-Identifier: <SPDX License Expression>` tag "declares the license the file is under". SPDX recommends that, when using it, you "reproduce the full license in the projects LICENSE file" ([SPDX 2.3 Annex E](https://github.com/spdx/spdx-spec/blob/support/2.3/chapters/using-SPDX-short-identifiers-in-source-files.md)).
- In REUSE, a `.license` companion file "takes precedence" over a file's own header, and a header is "the RECOMMENDED method" ([REUSE 3.3](https://reuse.software/spec-3.3/)).

### 3. How collections and analogues record provenance

#### Skill and agent-asset collections (inspected 2026-12-07 at the SHAs in the links)

| Collection | How it holds third-party content | Provenance fields recorded | License recorded? |
|---|---|---|---|
| Agent Skills spec ([agentskills.io/specification](https://agentskills.io/specification)) | n/a (format) | `SKILL.md` frontmatter: optional `license` ("License name or reference to a bundled license file") and `metadata` ("Arbitrary key-value mapping"). No standard provenance keys | Free text, not required to be SPDX |
| `vercel-labs/skills`, the `npx skills` CLI ([local.ts L14-L80](https://github.com/vercel-labs/skills/blob/fc1cc73bceaeba2ffa1d1d8f8a0096663f504c6b/src/lock/local.ts#L14-L80)) | Installs skills at `.agents/skills/<name>` (as symlinks, or as copies when the user chooses copies) and writes `skills-lock.json`, which "is meant to be checked into version control" | `source`, `sourceUrl`, `ref`, `commit` ("Git commit the skill was installed from"), `sourceType`, `skillPath`, `computedHash` (SHA-256 of installed files) | **No license field** in the lock entry |
| `flutter/packages` `third_party/skill-repos/` ([README](https://github.com/flutter/packages/blob/ab594a3ad29dedc67d7a42dbccdca115dcaa4331/third_party/skill-repos/README.md)) | One folder per upstream repo. Skills are installed with `npx skills`, then symlinked | A CLI-generated `skills-lock.json` per folder (the sampled lock was v1: `source`, `sourceType`, `skillPath`, `computedHash`, no commit) | Rule: "You **must** download and retain the original `LICENSE` file from the remote repository and place it directly inside" the folder |
| `github/awesome-copilot` `plugins/external.json` ([file](https://github.com/github/awesome-copilot/blob/a0468c8ac241c48387e5cd3048d211755c798fa9/plugins/external.json)) | References upstream; does not copy | 144 entries, each with `repository`, `version`, `author`, and `source.repo`. 133 have `source.sha`; 71 have `source.path`/`ref` | `license` on 143 of 144 entries. Mostly SPDX ids, but also free text (for example "Remotion License"). The validator treats non-SPDX values as "a warning, never an error" ([license.mjs L5-L8](https://github.com/github/awesome-copilot/blob/a0468c8ac241c48387e5cd3048d211755c798fa9/.github/scripts/lib/license.mjs#L5-L8)) |
| `github/awesome-copilot` skill folders | Some skills ship their own `LICENSE` and `NOTICE` | One skill's `NOTICE` names the original work's URL, "Original license" and author for content derived from another repository ([NOTICE](https://github.com/github/awesome-copilot/blob/a0468c8ac241c48387e5cd3048d211755c798fa9/skills/anti-ui-slop/NOTICE)) | Yes, in prose |
| `anthropics/claude-plugins-official` `marketplace.json` ([file](https://github.com/anthropics/claude-plugins-official/blob/c089d18a459b7dbe7f9bef0b72051eff412c5f80/.claude-plugin/marketplace.json)) | Mostly references upstream (161 `url` sources and 99 `git-subdir`). It also holds 14 copied folders in `external_plugins/`, some with a `LICENSE` | `source.url`, `path`, `ref`, `sha` (260 of 316 entries pinned by SHA), `author`, `homepage` | **0 of 316 entries** set `license`. The README says "Please see each linked plugin for the relevant LICENSE file" ([README L100-L102](https://github.com/anthropics/claude-plugins-official/blob/c089d18a459b7dbe7f9bef0b72051eff412c5f80/README.md#L100-L102)) |
| Claude Code marketplace schema ([marketplace reference](https://code.claude.com/docs/en/plugins/marketplace-reference)) | n/a (format) | `git-subdir` source with `url`, `path`, `ref`, `sha` ("a full 40-character lowercase commit SHA"). `archive` source with `sha256` | `license` is a display field, shared with `plugin.json` |
| `anthropics/skills`, `openai/skills` (links in §2) | First-party skills | None beyond the folder | A `LICENSE.txt` per skill folder |

#### Established analogues

- **SPDX 2.3, package information** ([chapter source](https://github.com/spdx/spdx-spec/blob/support/2.3/chapters/package-information.md)):
  - `PackageDownloadLocation` accepts the VCS form `<vcs_tool>+<transport>://<host_name>[/<path_to_repository>][@<revision_tag_or_branch>][#<sub_path>]`, with "the `@` delimiter for commits and the `#` delimiter for sub-paths". Example: `git+https://git.myproject.org/MyProject@da39a3ee…#lib/variable.rb`.
  - `PackageLicenseDeclared` lists "the licenses that have been declared by the authors of the package". `PackageLicenseConcluded` is what the document creator concluded.
  - `PackageCopyrightText` identifies "the copyright holders of the package". `PackageSupplier` and `PackageOriginator` are also defined.
- **REUSE 3.3** ([spec](https://reuse.software/spec-3.3/)):
  - Every license text goes in the root `LICENSES/` directory as `<SPDX-ID>.txt`. Licenses not on the SPDX list use `LicenseRef-…`. The directory "MUST NOT include any other files".
  - Licensing information attaches to a file through a comment header, a `.license` file, or `REUSE.toml`. `REUSE.toml` has `version = 1` and `[[annotations]]` tables with `path`, `precedence` (`closest`, `aggregate` or `override`), `SPDX-FileCopyrightText` and `SPDX-License-Identifier`.
  - "A REUSE.toml file MAY be located in any directory." `.reuse/dep5` "is deprecated".
  - REUSE has no fields for the upstream URL or commit.
- **Go modules** ([go.dev/ref/mod#vendoring](https://go.dev/ref/mod#vendoring), [vendor.go](https://github.com/golang/go/blob/1ba1e9af9b93fc524db24477024219782f9f8822/src/cmd/go/internal/modcmd/vendor.go#L405-L422)):
  - `vendor/modules.txt` holds "a list of vendored packages and the module versions they were copied from", one `# <module path> <version>` line per module plus `## explicit` markers.
  - `go mod vendor` copies metadata files whose names start with `AUTHORS`, `CONTRIBUTORS`, `COPYLEFT`, `COPYING`, `COPYRIGHT`, `LEGAL`, `LICENSE`, `NOTICE` or `PATENTS` "from parents of copied directories", up to the module root.
  - Go records no license field. It relies on the copied files.
- **Debian machine-readable `copyright` 1.0** ([format](https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/), [Policy §12.5](https://www.debian.org/doc/debian-policy/ch-docs.html)):
  - The header has a required `Format` and an optional `Source` ("an explanation of where the upstream source came from. Typically this would be a URL").
  - Each `Files` stanza requires `Files`, `Copyright` and `License`, and the last matching stanza wins.
  - Policy §12.5: "Every package must be accompanied by a verbatim copy of its distribution license(s)".
- **Chromium `README.chromium`** ([template](https://chromium.googlesource.com/chromium/src/+/main/third_party/README.chromium.template), [guide](https://chromium.googlesource.com/chromium/src/+/main/docs/adding_to_third_party.md)):
  - Fields are `Name`, `URL`, `Version`, `Revision` (required "for dependencies which have a git repository as an upstream"), `Update Mechanism` (`Autoroll`, `Manual`, `Static` or `Static.HardFork`), `License` (comma-separated SPDX ids), `License File`, `Shipped`, and `Local Modifications` ("None" if unmodified).
  - The guide says "Dependencies should not be added without a license file and license type."
- **licensee** ([docs](https://github.com/licensee/licensee/blob/f04714ed836bab2b84a71d1e993478bac31632c3/docs/what-we-look-at.md)):
  - It looks only at the root and the top-level `LICENSES/`. It does not look at dependencies' licensing, does not parse SPDX expressions in package files, and is not a compliance tool ("Compliance - multiple tools … and human review are needed").
  - Its rationale: "most popular licenses today *require* that the license itself be distributed along side the software. Simply putting the letters "MIT" or "GPL" in a configuration file doesn't really meet that requirement."

### 4. Minimal set of files and metadata per third-party package

The user's repository ends up holding the copied files. If that repository is public, or is shared in some other way, the user also distributes them. The license notices therefore have to sit inside each package directory, not only in the hub or its release notes. ToS §D.3 places on whoever posts the content the responsibility for "complying with any applicable licenses" ([ToS](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)).

#### A. Required by the license texts (per upstream license)

| Upstream license | Must be in the package directory | Source |
|---|---|---|
| MIT, ISC, BSD-2, BSD-3 | The upstream license file verbatim, with its copyright line(s). File headers left intact | License texts, §1 |
| Apache-2.0 | A copy of the license. The upstream `NOTICE` attributions, if upstream has a `NOTICE` (often at the repo root, outside the skill folder). File headers left intact. A prominent change notice inside **any file the hub modifies** | Apache-2.0 §4(a)–(d) |
| CC-BY-4.0 | The creator's identification, copyright notice, license notice, warranty-disclaimer notice and a URI to the material, plus the license text or URL. A modification indication, if anything was modified | CC-BY-4.0 §3(a) |
| CC-BY-SA-4.0 | As CC-BY. If the hub ever adapts the material, the adaptation must be under BY-SA 4.0 or later, or a compatible license | CC-BY-SA-4.0 §3(a)–(b) |
| CC0-1.0, Unlicense | Nothing | CC0 §2–3; Unlicense |
| No license | No permission to redistribute. The only grant is ToS §D.5, limited to the GitHub Service | GitHub Docs; ToS §D.5 |
| Custom or proprietary terms (for example, Figma Developer Terms) | Whatever those terms say. They must be read case by case. SPDX would use a `LicenseRef-…` id | openai/skills example; REUSE/SPDX `LicenseRef` |

#### B. Not legally required, but recorded by every analogue checked

| Field | Purpose | Equivalent in analogues |
|---|---|---|
| Source repository URL | Attribution (it also serves the CC "URI to the material"), resync | SPDX `PackageDownloadLocation`; `README.chromium` `URL`; skills-lock `source`/`sourceUrl`; Claude `git-subdir.url`; awesome-copilot `repository` |
| Path inside the repository | Re-fetch only this skill | SPDX `#<sub_path>`; skills-lock `skillPath`; Claude `git-subdir.path`; awesome-copilot `source.path` |
| Pinned commit SHA (plus ref) | Reproducibility and update tracking | SPDX `@<rev>`; `README.chromium` `Revision`; skills-lock `commit`/`ref`; Claude and awesome-copilot `sha`/`ref` |
| Declared license (SPDX expression, or `LicenseRef-…`) | Machine-checkable filtering | SPDX `PackageLicenseDeclared`; `README.chromium` `License`; awesome-copilot `license`; `SKILL.md` `license` |
| Path to license and notice file(s) in the package | Points to the required texts | `README.chromium` `License File` |
| Copyright holders or author | Attribution (BY "identification of the creator(s)") | SPDX `PackageCopyrightText`; Debian `Copyright` |
| Modification status (`none`, or a list) | Apache §4(b) and CC §3(a)(1)(B) evidence | `README.chromium` `Local Modifications` |
| Content hash | Detects drift from the recorded upstream | skills-lock `computedHash`; Claude `archive.sha256` |

#### Facts that will constrain the design (surfaced, not decided)

- **Upstream license and notice files are often outside the skill folder.** Copying only `skills/<name>/` can drop the `LICENSE` or `NOTICE`. Go's vendoring and the Flutter rule both pull them in explicitly (§3).
- **Repository-level license metadata is unreliable for skills.** It can be absent (`anthropics/skills`, `openai/skills`), and a folder's license can differ from the root (`awesome-copilot`). It can also be a non-open license (Figma terms). Licensee and the GitHub license API only see the root and top-level `LICENSES/` (§2).
- **Adding a separate file leaves upstream files unmodified. Editing `SKILL.md` does not.** Writing provenance into upstream frontmatter creates Apache §4(b) and CC §3(a)(1)(B) duties for that file (§1).
- **REUSE's single root `LICENSES/` conflicts with self-contained package directories** dropped into a user's repository. `REUSE.toml` can still sit inside each package (§3).
- **A user repository's displayed license is unaffected by nested package licenses,** because licensee reads only the root. Appending third-party pointers to the root `LICENSE`, as the ASF does, can break GitHub's detection, which GitHub Docs warn about (§2).
- **Current state of this repo** (read-only check at `3dd8b6b`): `skills/humanizer/LICENSE` and `skills/prune-tests/LICENSE` are copied upstream MIT licenses. The first 15 lines of their `SKILL.md` files carry no `license`, `metadata` or source fields.

## Unverified

- **Whether a separate metadata file, or an archive repackaging, counts as a "Derivative Work" (Apache-2.0) or "Adapted Material" (CC 4.0).** The texts point to no: Apache §1 excludes "separable" works and §4(b) speaks of "modified files"; CC §2(a)(4) covers format changes. I found no authoritative interpretation (court, ASF legal or CC legal FAQ) that addresses this case directly.
- **Whether Apache-2.0 §4(d) obliges carrying `NOTICE` content when redistributing *unmodified* copies.** The literal text says "any Derivative Works that You distribute". ASF policy propagates `NOTICE` for bundled dependencies, but that is ASF's internal release policy.
- **Whether an SPDX id plus a URL, without the full license text, would satisfy MIT, BSD or ISC.** The texts require the notice "in all copies". The licensee maintainers and SPDX Annex E point toward including full texts. There is no legal ruling here.
- **Whether CC §3(a)(2)'s "reasonable manner" lets a provenance-file link replace shipping CC attribution and license text** inside a package that is committed into another repository.
- **Whether ToS §D.5 covers `git clone` to a local machine, or copying into a non-fork repository, for unlicensed content.** The text says "through the Service as permitted by GitHub's functionality". GitHub publishes no further interpretation that I found.
- **Which license governs when the root and sub-folder licenses differ and a file has no header.** No primary legal source covers this. Only tool conventions exist (REUSE `closest`, Debian last match, Chromium "and").
- **Whether github.com currently runs the licensee version that scans top-level `LICENSES/`.** The licensee repository documents it; GitHub Docs do not mention it.
- **Whether a user committing package files into a *private* repository "distributes" or "Shares" them** under each license's definitions. Not researched.
- **Copyrightability of very short `SKILL.md` files, moral rights, and jurisdiction-specific exceptions.** Not researched.
- **Leads from a web search that I did not inspect at the source:** individual repositories reported to keep an `UPSTREAM-SKILLS.md` import table (repo, commit, date, "byte-identical" rule), a bundled-skills `NOTICE.md` with a per-skill "modified" flag, and a skill set with source repo, ref and tree SHA in its frontmatter plus a drift check.

## Sources

License texts
- MIT: https://opensource.org/license/mit, https://github.com/spdx/license-list-data/blob/main/text/MIT.txt
- Apache-2.0: https://www.apache.org/licenses/LICENSE-2.0.txt (also https://www.apache.org/licenses/LICENSE-2.0)
- BSD-2-Clause: https://opensource.org/license/bsd-2-clause
- BSD-3-Clause: https://opensource.org/license/bsd-3-clause
- ISC: https://opensource.org/license/isc-license-txt, https://github.com/spdx/license-list-data/blob/main/text/ISC.txt
- CC-BY-4.0: https://creativecommons.org/licenses/by/4.0/legalcode.txt
- CC-BY-SA-4.0: https://creativecommons.org/licenses/by-sa/4.0/legalcode.txt
- CC0-1.0: https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt
- Unlicense: https://unlicense.org/UNLICENSE
- SPDX License List data (release 2026-11-25): https://github.com/spdx/license-list-data

Guidance and policy
- CC FAQ (software, collections, adaptations, attribution): https://creativecommons.org/faq/
- ASF licensing how-to (LICENSE vs NOTICE, bundling): https://infra.apache.org/licensing-howto.html
- GitHub Docs, Licensing a repository: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository
- GitHub Terms of Service §D (effective date 2026-04-27): https://docs.github.com/en/site-policy/github-terms/github-terms-of-service; source: https://raw.githubusercontent.com/github/docs/main/content/site-policy/github-terms/github-terms-of-service.md; previous wording: https://github.com/github/docs/blob/836fb8f1a60d620e10a8f2a1311e3c2eb24ba06a/content/site-policy/github-terms/github-terms-of-service.md; change commit: https://github.com/github/docs/commit/301baf10d6e9
- GitHub REST, Get the license for a repository: https://docs.github.com/en/rest/licenses/licenses#get-the-license-for-a-repository
- choosealicense.com, No license: https://choosealicense.com/no-permission/

Specifications and analogues
- REUSE Specification 3.3: https://reuse.software/spec-3.3/
- SPDX 2.3 package information: https://github.com/spdx/spdx-spec/blob/support/2.3/chapters/package-information.md
- SPDX 2.3 Annex E, short identifiers in source files: https://github.com/spdx/spdx-spec/blob/support/2.3/chapters/using-SPDX-short-identifiers-in-source-files.md
- Go modules reference, vendoring: https://go.dev/ref/mod#vendoring
- Go `vendor.go` metadata copying: https://github.com/golang/go/blob/1ba1e9af9b93fc524db24477024219782f9f8822/src/cmd/go/internal/modcmd/vendor.go#L405-L422
- Debian copyright-format 1.0: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
- Debian Policy §12.5: https://www.debian.org/doc/debian-policy/ch-docs.html
- Chromium, Adding to third_party: https://chromium.googlesource.com/chromium/src/+/main/docs/adding_to_third_party.md
- Chromium `README.chromium.template`: https://chromium.googlesource.com/chromium/src/+/main/third_party/README.chromium.template
- licensee, What we look at: https://github.com/licensee/licensee/blob/f04714ed836bab2b84a71d1e993478bac31632c3/docs/what-we-look-at.md

Skill and plugin collections (pinned SHAs as inspected 2026-12-07)
- Agent Skills specification: https://agentskills.io/specification
- anthropics/skills: https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0
- openai/skills: https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431
- vercel-labs/skills lock schema: https://github.com/vercel-labs/skills/blob/fc1cc73bceaeba2ffa1d1d8f8a0096663f504c6b/src/lock/local.ts
- flutter/packages third_party/skill-repos: https://github.com/flutter/packages/tree/ab594a3ad29dedc67d7a42dbccdca115dcaa4331/third_party/skill-repos
- github/awesome-copilot: https://github.com/github/awesome-copilot/tree/a0468c8ac241c48387e5cd3048d211755c798fa9
- anthropics/claude-plugins-official: https://github.com/anthropics/claude-plugins-official/tree/c089d18a459b7dbe7f9bef0b72051eff412c5f80
- Claude Code marketplace reference: https://code.claude.com/docs/en/plugins/marketplace-reference

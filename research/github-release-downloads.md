# How GitHub counts release downloads, and what an installer can reach without logging in

Research ticket: GitHub issue #82. Researched 2026-12-07 against github.com (public repositories). Empirical checks were run from one Windows machine behind one public IP, on 2026-12-08 between 04:26 and 05:20 UTC; each one is labelled **Observed** with the command used. All times below are UTC on 2026-12-08.

## Question

For a public GitHub repository:

1. What increments a release asset's `download_count`? Which access paths count (browser click, `curl -L` or `Invoke-WebRequest` on `browser_download_url`, the REST asset endpoint with `Accept: application/octet-stream`, the `releases/latest/download/<name>` redirect), which do not (raw.githubusercontent.com, source-code zip/tarball, `git clone`/fetch), and is the count deduplicated, delayed or capped?
2. What download and traffic data can owners or admins see, for how long, at what granularity, and who can access it?
3. What rate limits apply to a client that is not logged in (REST API, raw.githubusercontent.com, release asset downloads, the `releases/latest` redirect), what happens when they are exceeded, and what does that mean for an installer that reads a catalog on every run?
4. What limits apply to releases and assets per repository, asset size, and total release storage?

## Short answer

- `download_count` is one cumulative integer per release asset (REST `download_count`, GraphQL `downloadCount`). GitHub's docs name the field but do not define what increments it, whether it is deduplicated, delayed or capped. [REST assets](https://docs.github.com/en/rest/releases/assets)
- Observed in this session: one unauthenticated download through each of `curl -L` on `browser_download_url`, PowerShell `Invoke-WebRequest`, and the REST asset endpoint with `Accept: application/octet-stream` each added exactly 1; so did a `HEAD`-only request (`curl -IL`). `releases/latest/download/<name>` was not download-tested; it answers with a `302` to the ordinary `releases/download/<tag>/<name>` URL that was tested. Each increment appeared about 10 minutes after the request, and a busy asset's count moved in jumps about every 10 minutes.
- Observed deduplication was partial: repeat downloads from the same IP 70 s or 16 min apart each counted, but two identical requests one second apart counted once. GitHub documents no rule for this.
- Only release assets carry a documented count. GitHub states counts exclude source-code tarball/zipball downloads; no counter is documented for raw.githubusercontent.com files, and `git clone` shows up only as a repository-wide clone total in the 14-day Traffic API (fetches are not counted). [Changelog 2026-06-30](https://github.blog/changelog/2026-06-30-releases-sidebar-navigation-and-per-asset-download-counts/), [Viewing traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)
- Anyone can read `download_count` of a public repo's published releases, without logging in; since 2026-06-30 users with write access also see it in the Releases UI. The count is a lifetime total with no time series and no per-client, per-country or per-user-agent breakdown.
- The Traffic API (views, clones, top-10 referrers, top-10 paths) needs write access, covers only the last 14 days, at day or week granularity, and does not mention release downloads. [Traffic API](https://docs.github.com/en/rest/metrics/traffic)
- Unauthenticated REST API: 60 requests per hour per originating IP, shared by every unauthenticated client behind that IP. A `304 Not Modified` is free only for authenticated requests; an unauthenticated `304` was observed to consume budget. GraphQL has no unauthenticated allowance (observed limit 0). [Rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- raw.githubusercontent.com is named in GitHub's May 2025 tightening of unauthenticated limits, and a GitHub staff member confirmed throttling of logged-out github.com browsing in the same period; GitHub has published no numbers for either, and community threads report unexplained 429s on raw URLs. [Changelog 2025-05-08](https://github.blog/changelog/2025-05-08-updated-rate-limits-for-unauthenticated-requests/), [#159123](https://github.com/orgs/community/discussions/159123)
- No rate limit is documented for release asset downloads or the `releases/latest/download/` redirect; GitHub states "no limit on the total size of a release, nor bandwidth usage", subject to the Acceptable Use "excessive service use" clause. [About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- Per release: up to 1000 assets, each under 2 GiB. No documented limit on the number of releases per repository. `releases/latest` is a single repository-wide pointer (one "latest" release), not one per package.

## Findings

### 1. What increments `download_count`

**Documented**

- The asset object has `download_count: required, integer`; the page says nothing about what increments it. [REST assets](https://docs.github.com/en/rest/releases/assets) GraphQL's `ReleaseAsset.downloadCount (Int!)` is described only as "The number of times this asset was downloaded." [GraphQL Releases reference](https://docs.github.com/en/graphql/reference/releases)
- "You can also use the Releases API to gather information, such as the number of times people download a release asset." [About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- The releases endpoints "replace the endpoints to manage downloads. You can retrieve the download count and browser download URL from these endpoints." [REST releases](https://docs.github.com/en/rest/releases/releases)
- Two documented ways to fetch an asset's bytes: "If within a browser, fetch the location specified in the browser_download_url key provided in the response. Alternatively, set the Accept header of the request to application/octet-stream. The API will either redirect the client to the location, or stream it directly if possible. API clients should handle both a 200 or 302 response." [REST assets](https://docs.github.com/en/rest/releases/assets#get-a-release-asset)
- `releases/latest/download/<asset-name>` is the documented direct link to an asset of the latest release: "To link directly to a download of your latest release asset that was manually uploaded, the suffix is `/releases/latest/download/asset-name.zip`." [Linking to releases](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases)
- Source archives are excluded: "Download counts do not include tarball or zipball downloads because those are not included in the API response." [Changelog 2026-06-30](https://github.blog/changelog/2026-06-30-releases-sidebar-navigation-and-per-asset-download-counts/) Source archives are "generated on request, cached for a while, and then deleted". [Downloading source code archives](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives)
- raw.githubusercontent.com serves repository files in raw form [Repository limits, "Text limits"](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits#text-limits); those files are not release assets. The docs read for this ticket define a download counter only on the release asset object, and document none for raw files. [REST assets](https://docs.github.com/en/rest/releases/assets)
- `git clone`: the Traffic graph counts "full clones (not fetches)" for the whole repository; the docs describe no per-file or per-directory counter. [Viewing traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)
- **Docs are silent** on: deduplication per client/IP, bot filtering, update delay, any cap, whether `HEAD` or interrupted downloads count, and whether the API `application/octet-stream` route counts. No GitHub staff answer on these points was found in GitHub Community discussions.

**Observed** (no login for the downloads). Test assets were the `*_checksums.txt` files (463–824 bytes) of four old `cli/cli` releases, chosen because they are tiny and rarely downloaded, one asset per access path so each path could be told apart. Counts were read by polling `gh api repos/cli/cli/releases/assets/<id> --jq .download_count` every 20–35 s.

| Asset (id) | Access path | Requested (UTC) | Count before | Count after | Increment first seen (UTC) |
| --- | --- | --- | --- | --- | --- |
| `v0.5.0/gh_0.5.0_checksums.txt` (17533692) | `curl -sSL` on `browser_download_url` | 04:27:16 | 5721 | 5722 | 04:37:50 (absent ~04:37:19) |
| `v0.5.1/gh_0.5.1_checksums.txt` (17632253) | `curl -sSL -H "Accept: application/octet-stream" https://api.github.com/repos/cli/cli/releases/assets/17632253` | 04:32:46 | 696 | 697 | 04:43:10 (absent ~04:42:36) |
| `v0.5.2/gh_0.5.2_checksums.txt` (17657343) | PowerShell `Invoke-WebRequest -UseBasicParsing` on `browser_download_url` | 04:32:51 | 1047 | 1048 | 04:43:10 (absent ~04:42:36) |
| `v0.5.3/gh_0.5.3_checksums.txt` (17775114) | `curl -sSIL` (HEAD requests only, following the redirect) | 04:32:47 | 705 | 706 | 04:43:10 (absent ~04:42:36) |

- Each path moved its asset's count by exactly 1, including the `HEAD`-only request, which transferred no file body. Which hop (github.com or release-assets.githubusercontent.com) records the download is not visible.
- Each increment appeared about 10 minutes after the request, not immediately.
- A popular asset in the same repository (`gh_2.106.1_linux_amd64.tar.gz`, id 829690864), sampled every ~20 s from 04:34 to 05:11, changed only four times, each a single jump: 137377 → 137620 at 04:40:27, → 137857 at 04:50:17, → 138081 at 05:00:18, → 138343 at 05:10:19 (+224 to +262 roughly every 10 minutes, flat in between). Counts become visible in steps, not per download.

Repeat downloads from the same IP (to probe deduplication):

| Asset (id) | Requests | Requested (UTC) | Count change | Increments first seen (UTC) |
| --- | --- | --- | --- | --- |
| `v0.5.0` checksums (17533692) | 2nd `curl -sSL`, 16 min after the 1st | 04:43:26 | 5722 → 5723 (+1) | 04:53:49 |
| `v0.5.2` checksums (17657343) | two `curl -sSL` runs back-to-back, same user agent, separate processes | 04:43:26 and 04:43:27 | 1048 → 1049 (**+1 for 2 requests**) | 04:53:49; still 1049 at 05:15:19 |
| `v0.5.3` checksums (17775114) | `curl -sSL` then PowerShell `Invoke-WebRequest` back-to-back (different user agents) | 04:59:27 and 04:59:28 | 706 → 708 (+2) | 05:09:39 |
| `v0.5.1` checksums (17632253) | two `curl -sSL` runs 70 s apart, same user agent | 04:59:27 and 05:00:37 | 697 → 698 → 699 (+1, +1) | 05:09:39 and 05:10:58 |

- Downloads minutes apart from the same IP and client each counted. Two identical requests one second apart counted once; two requests one second apart with different user agents counted twice. What GitHub keys any deduplication on, and over what window, is not documented and was not determined.
- Every increment in both tables appeared about 10 minutes after its request (bracketed by polls, each fell between 9.9 and 10.6 minutes).
- Caveat: other people could have downloaded the same old files in the same minutes. Each count moved by the amount these requests explain, which makes that unlikely but does not exclude it. Single samples from one IP; not repeated on other networks.

Redirects seen on the download paths:

- `curl -sSL https://github.com/cli/cli/releases/download/v0.5.0/gh_0.5.0_checksums.txt` (no login) returned `302 Found` to `https://release-assets.githubusercontent.com/github-production-release-asset/...` with a signed query string, then `200 OK` with the 463-byte file. The `302` carried `Cache-Control: no-cache` and no `x-ratelimit-*` headers.
- `curl -sI https://github.com/cli/cli/releases/latest/download/does-not-matter.txt` returned `302 Found` with `Location: https://github.com/cli/cli/releases/download/v2.106.1/does-not-matter.txt`, i.e. the redirect rewrites to the ordinary `browser_download_url` form of the current latest release and does so before checking that the asset exists. No `x-ratelimit-*` headers.
- The same count was readable unauthenticated (`curl https://api.github.com/repos/cli/cli/releases/assets/17533692`) and via GraphQL (`downloadCount`, authenticated).

### 2. What owners and admins can see

**Release asset counts**

- Who: "Information about published releases are available to everyone. Only users with push access will receive listings for draft releases." [REST releases, List releases](https://docs.github.com/en/rest/releases/releases#list-releases) Observed: an unauthenticated `GET /repos/cli/cli/releases/assets/17533692` returned `download_count`. In the web UI, "Users with write access can also now see download counts per release asset directly in the Releases UI. Previously, this data was only available through the API." [Changelog 2026-06-30](https://github.blog/changelog/2026-06-30-releases-sidebar-navigation-and-per-asset-download-counts/)
- Granularity: one integer per asset; the asset schema has no time series, unique-client, referrer, country or user-agent fields. [REST assets](https://docs.github.com/en/rest/releases/assets#get-a-release-asset)
- Retention: the docs state none. The count is a field of the asset object; history is only available if someone records snapshots.

**Repository traffic** (REST `GET /repos/{owner}/{repo}/traffic/clones`, `/traffic/views`, `/traffic/popular/referrers`, `/traffic/popular/paths`) [Traffic API](https://docs.github.com/en/rest/metrics/traffic)

- Who: "for repositories that you have write access to"; the UI says "Anyone with push access to a repository can view its traffic". [Traffic API](https://docs.github.com/en/rest/metrics/traffic), [Viewing traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository) Fine-grained tokens need the repository "Administration" permission (read) for all four endpoints. [Fine-grained PAT permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens#repository-permissions-for-administration)
- Retention: clones and views "for the last 14 days"; referrers and popular content "over the last 14 days". [Traffic API](https://docs.github.com/en/rest/metrics/traffic)
- Granularity: clones and views take `per=day|week` (default `day`); "Timestamps are aligned to UTC midnight of the beginning of the day or week. Week begins on Monday." Each bucket has `count` and `uniques`. Referrers and paths return the top 10 only, each with `count` and `uniques`. [Traffic API](https://docs.github.com/en/rest/metrics/traffic)
- Freshness: "Full clones and visitor information update hourly, while referring sites and popular content sections update daily. All data in the traffic graph uses the UTC+0 timezone." [Viewing traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)
- What is counted: "full clones (not fetches), visitors from the past 14 days, referring sites, and popular content". The docs do not say whether release asset downloads appear in views or popular paths. [Viewing traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)

### 3. Rate limits for a client that is not logged in

**REST API (api.github.com)** [Rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

- "Unauthenticated requests are associated with the originating IP address, not with the user or application that made the request. The primary rate limit for unauthenticated requests is 60 requests per hour." Authenticated users get 5,000 per hour; `GITHUB_TOKEN` in Actions gets 1,000 per hour per repository.
- Secondary limits apply as well: no more than 100 concurrent requests; no more than 900 points per minute for REST (most `GET` = 1 point); no more than 90 s CPU time per 60 s; "These secondary rate limits are subject to change without notice."
- Exceeding: primary limit returns `403` or `429` with `x-ratelimit-remaining: 0`; do not retry before `x-ratelimit-reset`. Secondary limit returns `403` or `429`; honour `retry-after`, otherwise wait at least one minute, then back off exponentially. "Continuing to make requests while you are rate limited may result in the banning of your integration."
- Conditional requests: "Making a conditional request does not count against your primary rate limit if a `304` response is returned and the request was made while correctly authorized with an `Authorization` header." [Best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests)
- **Observed:** an unauthenticated `GET /repos/cli/cli/releases/latest` returned `X-RateLimit-Limit: 60`, `X-RateLimit-Resource: core`, `Cache-Control: public, max-age=60, s-maxage=60` and an `ETag`. Repeating it with `If-None-Match: <etag>` returned `304 Not Modified`. In a repeat run, three back-to-back conditional requests each returned `304` with `X-RateLimit-Used` 26, 27, 28, so each unauthenticated `304` was charged 1.
- **Observed:** the `ETag` of `GET /repos/cli/cli/releases/latest` changed between 04:27 and 04:32 UTC while `Last-Modified` stayed `Fri, 04 Dec 2026 00:16:17 GMT`. Release objects embed every asset with its `download_count` (seen in `gh api repos/cli/cli/releases/tags/v0.5.0`), so a likely cause is that the counts changed; that cause is an inference, not documented.
- **Observed:** unauthenticated `GET https://api.github.com/rate_limit` reported `core: limit 60, used 17` about 80 seconds after this session's first unauthenticated call, when this session had made 4 counted calls. The extra 13 are consistent with other processes sharing the machine's public IP, but GitHub also warns that "rate limit values can vary from one response to the next based on the location handling the request", and a later `/rate_limit` call returned a different window (`used 2`, different reset time), so the attribution is not certain. The same first response reported `graphql: limit 0, remaining 0`, and an unauthenticated `POST /graphql` returned `403` "API rate limit exceeded". The GraphQL rate-limit page lists only authenticated tiers. [GraphQL rate limits](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api)
- API ToS: "Abuse or excessively frequent requests to GitHub via the API may result in the temporary or permanent suspension of your Account's access to the API." [Terms of Service, H](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#h-api-terms)

**raw.githubusercontent.com**

- GitHub announced on 2025-05-08 that it is "rolling out updates to rate limits for requests made without authentication. These changes will apply to operations like cloning repositories over HTTPS, anonymously interacting with our REST APIs, and downloading files from raw.githubusercontent.com." It gives no numbers and recommends authentication. [Changelog 2025-05-08](https://github.blog/changelog/2025-05-08-updated-rate-limits-for-unauthenticated-requests/)
- GitHub Status incident "Increase in 429s for Git Operations" (2025-07-28 16:31 UTC to 2025-07-29 12:05 UTC): "users saw degraded Git Operations for raw file downloads ... due to a sustained increase in unauthenticated repository traffic. We mitigated the incident by applying regional rate limiting ... and addressed a bug that impacted the caching of raw requests." [GitHub Status](https://www.githubstatus.com/incidents/spbr5ff8hyt2)
- No published numeric limit was found in GitHub docs or changelog. Community threads (no GitHub staff reply) report `429 Too Many Requests` on raw URLs for install scripts and `curl`, including from users who say they made few requests. [#157887](https://github.com/orgs/community/discussions/157887), [#177971](https://github.com/orgs/community/discussions/177971), [#178024](https://github.com/orgs/community/discussions/178024), [#159645](https://github.com/orgs/community/discussions/159645)
- **Observed:** `curl -I https://raw.githubusercontent.com/cli/cli/trunk/README.md` returned `Cache-Control: max-age=300`, an `ETag`, `Via: 1.1 varnish`, `X-Cache: MISS`, and no `x-ratelimit-*` headers.

**github.com web routes, including `releases/download/...` and `releases/latest/download/...`**

- No rate limit is documented for release asset downloads. "There is no limit on the total size of a release, nor bandwidth usage." [About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) "We don't limit the total size of the binary files in the release or the bandwidth used to deliver them." [About large files](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github#distributing-large-binaries)
- That is bounded by policy: "If we determine your Service usage to be significantly excessive in relation to other users of similar features, we reserve the right to suspend your Account, throttle your file hosting, or otherwise limit your activity". [Acceptable Use Policies, 9](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies) The policies also prohibit "excessive automated bulk activity".
- A GitHub staff member (self-identified "Martin from GitHub") wrote in May 2025 that 429s seen by logged-out users browsing github.com were "an unintended consequence" of limits aimed at anonymous scraping and that throttling was adjusted; no numbers were given. [#159123](https://github.com/orgs/community/discussions/159123)
- **Observed:** the `302` responses from `github.com/.../releases/download/...` and `github.com/.../releases/latest/download/...` carried no `x-ratelimit-*` headers; the final bytes came from `release-assets.githubusercontent.com` via a signed, per-request URL. Neither host's limits are documented.
- Downloading through the API route (`GET /repos/{owner}/{repo}/releases/assets/{id}` with `Accept: application/octet-stream`) is an api.github.com request. **Observed:** unauthenticated, it returned `302` to release-assets.githubusercontent.com with `X-RateLimit-Used: 29` / `X-RateLimit-Remaining: 31`, i.e. it is charged against the 60/hour core budget. The github.com `browser_download_url` route returned no rate-limit headers, so whatever limit applies there is not visible to the client.

### 4. Limits on releases and assets

- "Up to 1000 release assets may be associated with a single release. Each file included in a release must be under 2 GiB. There is no limit on the total size of a release, nor bandwidth usage." [About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)
- A second page words the per-file limit differently: "each individual file must be smaller than the maximum file size limit for Git LFS on your plan" [About large files](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github#distributing-large-binaries), which is 2 GB on Free and Pro, 4 GB on Team, 5 GB on Enterprise Cloud. [About Git LFS](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-git-large-file-storage) The two pages disagree for Team and Enterprise Cloud plans.
- Number of releases per repository: no limit is stated in About releases, the releases REST reference, or Repository limits. [Repository limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits)
- Listing: `GET /repos/{owner}/{repo}/releases` pages at most 100 per page (default 30). [REST releases](https://docs.github.com/en/rest/releases/releases#list-releases)
- Names: uploading an asset with the same filename as an existing one returns an error; the old asset must be deleted first. "GitHub renames asset filenames that have special characters, non-alphanumeric characters, and leading or trailing periods." Uploads need authentication. [REST assets, Upload](https://docs.github.com/en/rest/releases/assets#upload-a-release-asset)
- Publishing pace: creating a release "triggers notifications. Creating content too quickly using this endpoint may result in secondary rate limiting." [REST releases, Create](https://docs.github.com/en/rest/releases/releases#create-a-release) The general content-creation limit is "no more than 80 content-generating requests per minute and no more than 500 content-generating requests per hour". [Rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#about-secondary-rate-limits)
- Immutable releases (optional setting): once published, "Release assets cannot be modified or deleted", the tag cannot be moved or deleted while the release exists, and a deleted immutable release's tag name cannot be reused. [Immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)
- "Latest" is one per repository: "The latest release is the most recent non-prerelease, non-draft release, sorted by the created_at attribute", overridable with `make_latest` (`true`, `false`, `legacy`); "Drafts and prereleases cannot be set as latest." [REST releases](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)

## Implications for an unauthenticated installer

Facts only; no design choice is made here.

- Each api.github.com request an installer makes without a token (most `GET`s; `GET /rate_limit` is exempt from the primary limit) costs 1 of 60 per hour, and because the limit is keyed to the originating IP, the 60 are shared by all unauthenticated clients behind the same public IP (offices, NAT, shared CI egress). The remaining count seen by any one client can also vary between responses because GitHub serves requests from several regions.
- An unauthenticated conditional request that returns `304` still costs 1 (observed); the documented exemption applies only to authenticated requests.
- Building a catalog from the releases API costs at least ceil(number of releases / 100) calls per run (`per_page` max 100).
- GraphQL is not usable without a token (observed limit 0).
- Release asset URLs on github.com (`/releases/download/<tag>/<name>` and `/releases/latest/download/<name>`) have no documented rate limit and returned no rate-limit headers; their bytes come from release-assets.githubusercontent.com.
- raw.githubusercontent.com is under undisclosed unauthenticated limits (2025 changelog) with community-reported 429s; observed responses are cacheable for 300 s.
- `releases/latest` resolves to one release for the whole repository, so `/releases/latest/download/<name>` only reaches assets attached to that single release.
- `download_count` cannot tell a person from a CI job, a retry, a mirror or a crawler: the only data is one cumulative integer per asset. In this session every fetch path an installer could use (curl, PowerShell, the API octet-stream route, and even a `HEAD` request) added 1, repeat fetches minutes apart from the same IP each added 1, and increments became visible about 10 minutes later. Source zip/tarball downloads are documented as not counted; `git clone` and raw-file fetches are not release asset downloads, and no per-file counter is documented for them.
- Counts are public, so anyone (including the hub's own tooling, without a token) can read them; trends need periodic snapshots because the API exposes only the current total, with no history. Traffic data needs write access and disappears after 14 days unless copied.
- On a `403`/`429` from api.github.com the documented behaviour is to wait until `x-ratelimit-reset` (or `retry-after`); continuing to retry while limited "may result in the banning of your integration".

## Unverified

- GitHub's actual counting rules: whether and how `download_count` deduplicates (key and window), whether it filters bots, and how it schedules updates. GitHub docs and changelog are silent and no staff answer was found. This session's observations (about 10-minute lag; two identical requests one second apart counted once; requests 70 s apart or with different user agents counted separately) come from a handful of requests from one IP and may not generalise or stay stable.
- Whether a download through `releases/latest/download/<name>` counts. Not download-tested; it `302`-redirects to the `releases/download/<tag>/<name>` form, which did count.
- Whether a browser click behaves like `curl`. Not tested; it uses the same `browser_download_url` (per the REST docs), but browsers send different headers.
- Whether ranged or interrupted downloads count. A `HEAD`-only request did count once in this session; one sample.
- Whether an unauthenticated `304` is always charged, or whether the observation reflects only this IP and moment; two small tests, four `304` responses in all.
- The numeric unauthenticated limits for raw.githubusercontent.com, github.com web pages, `releases/latest` redirects and release-assets.githubusercontent.com; none are published.
- Community claim that a request header (`Accept-Language: zh-CN`) triggers 429s on githubusercontent.com hosts ([#157887](https://github.com/orgs/community/discussions/157887)); disputed in the same thread, no staff reply.
- Community claim that githubusercontent.com hosts are rate-limited separately from the API and regardless of authentication ([#159645](https://github.com/orgs/community/discussions/159645)); no staff reply.
- Whether deleting and re-uploading an asset (required to replace a same-named file) resets its count to 0. The count belongs to the asset object, so a new upload is expected to start from 0, but no source states it.
- Whether release assets count toward repository size or any storage quota; docs say only that total release size is unlimited.
- Third-party statement that GitHub does not cap the number of releases per repository ([devopsvisions](https://devopsvisions.github.io/posts/github-limits)); GitHub docs are silent rather than explicit.

## Sources

GitHub Docs (fetched 2026-12-07 via `https://docs.github.com/api/article/body?pathname=...`):

- About releases: https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
- Linking to releases: https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases
- Managing releases in a repository: https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
- REST API endpoints for releases: https://docs.github.com/en/rest/releases/releases
- REST API endpoints for release assets: https://docs.github.com/en/rest/releases/assets
- GraphQL reference, Releases (ReleaseAsset): https://docs.github.com/en/graphql/reference/releases
- REST API endpoints for repository traffic: https://docs.github.com/en/rest/metrics/traffic
- Viewing traffic to a repository: https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository
- Rate limits for the REST API: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- Best practices for using the REST API: https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api
- REST API endpoints for rate limits: https://docs.github.com/en/rest/rate-limit/rate-limit
- Rate limits and query limits for the GraphQL API: https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api
- Permissions required for fine-grained personal access tokens: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
- Downloading source code archives: https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives
- Repository limits: https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits
- About large files on GitHub: https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github
- About Git Large File Storage: https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-git-large-file-storage
- Immutable releases: https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases
- GitHub Acceptable Use Policies: https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies
- GitHub Terms of Service (H. API Terms): https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#h-api-terms

GitHub changelog and status:

- Updated rate limits for unauthenticated requests (2025-05-08): https://github.blog/changelog/2025-05-08-updated-rate-limits-for-unauthenticated-requests/
- Releases: Sidebar navigation and per-asset download counts (2026-06-30): https://github.blog/changelog/2026-06-30-releases-sidebar-navigation-and-per-asset-download-counts/
- GitHub Status incident "Increase in 429s for Git Operations" (2025-07-29): https://www.githubstatus.com/incidents/spbr5ff8hyt2

GitHub Community discussions (staff status noted in the text):

- #159123 (staff reply): https://github.com/orgs/community/discussions/159123
- #157887 (no staff reply): https://github.com/orgs/community/discussions/157887
- #159645 (no staff reply): https://github.com/orgs/community/discussions/159645
- #177971 (no staff reply): https://github.com/orgs/community/discussions/177971
- #178024 (no staff reply): https://github.com/orgs/community/discussions/178024

Third-party lead (not relied on):

- https://devopsvisions.github.io/posts/github-limits

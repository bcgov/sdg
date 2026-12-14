# DevSecOps configuration

What scans SDG, when it runs, what it covers, what blocks a change, where SBOMs are kept, how exceptions are recorded,
and the record of clean scans. Remediation windows are in [SECURITY.md](../SECURITY.md#vulnerability-triage-slas).
Covers ISRA PR.IP-12 and DE.CM-8 (SDG-760).

## Pipeline configuration

| Tool                             | What it checks                                                                                                  | When it runs                                              | Blocks                                                                                                                                                | Where                                            |
| :------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------- |
| Trivy, release image scan        | OS packages and libraries in every image PROD deploys, CRITICAL and HIGH with a fix available                   | Every release and rollback, before the PROD deploy        | **The PROD deploy.** A rollback can skip it only by dispatching `skip_scan=true`, behind the prod approval                                            | `release.yml` job `scan`                         |
| Trivy, repository scan           | Lockfile dependencies, committed secrets, Dockerfile and Helm misconfigurations, every severity                 | Every PR, every push to `main`, weekly (Sunday 11:00 UTC) | Nothing: reports to the Security tab for triage                                                                                                       | `analysis.yml` job `trivy`                       |
| CodeQL (GitHub default setup)    | JavaScript/TypeScript and Actions code weaknesses                                                               | Every PR, every push to `main`, weekly                    | **Merge**, at high or higher (ruleset `main`)                                                                                                         | Repository settings, `scripts/setup-github.sh`   |
| SonarCloud                       | Bugs, vulnerabilities, security hotspots, coverage, duplication                                                 | Every PR and push to `main`                               | The PR's **SonarCloud Code Analysis** check fails when the quality gate does (e.g. under 80% coverage on new code). It isn't a ruleset-required check | `analysis.yml` (`bcgov/action-test-and-analyse`) |
| OWASP ZAP                        | The running TEST portal, console and gateway hosts, one at a time: headers, injection, XSS and other DAST rules | Weekly (Scheduled workflow)                               | Nothing: findings open or update each host's "ZAP Security Report" issue                                                                              | `scheduled.yml`, rules in `.zap/rules.tsv`       |
| Dependabot alerts                | Known vulnerabilities in the dependency graph                                                                   | On each new advisory                                      | Nothing: alerts in the Security tab                                                                                                                   | Repository settings                              |
| Renovate                         | Out-of-date dependencies, actions and base images                                                               | Continuously                                              | Nothing: opens PRs                                                                                                                                    | `renovate.json`                                  |
| Secret scanning, push protection | Credentials in commits                                                                                          | Every push                                                | **The push**                                                                                                                                          | Repository settings                              |
| Image hardening checks           | Every image starts with all capabilities dropped; the edge's security headers, CSP, CORP                        | By hand, before changing an image or the edge             | Nothing (not in CI)                                                                                                                                   | `scripts/images-smoke.sh`                        |

Merges to `main` require `PR Results`, `Analysis Results` and `Validate Results` and CodeQL with no high alerts
([DEVELOPER.md](../DEVELOPER.md#repository-configuration)). The repository Trivy scan is deliberately not a merge gate:
advisories arrive on their own schedule, not a contributor's. The release scan is where a known fixable CRITICAL or
HIGH stops, because that is the point at which it would reach residents.

## Coverage

| Asset                                                                                                                  | Scanned by                                                                        | Gap                                                                                                          |
| :--------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| Source repository `bcgov/sdg` (the only SDG repository)                                                                | CodeQL, SonarCloud, Trivy repository scan, secret scanning, Dependabot, Renovate  | None                                                                                                         |
| SDG images in GHCR: portal-web, portal-api, console-web, console-api, gateway-api, core-api, shared-ui, database, edge | Trivy release image scan (blocks), Red Hat ACS at runtime, Renovate (base images) | Images aren't scanned at PR time, only at release                                                            |
| Platform images: Crunchy Postgres (PGO), Grafana, Loki, Tempo, Alloy, Prometheus                                       | Red Hat ACS at runtime, Renovate (observability versions)                         | Not scanned by the pipeline                                                                                  |
| TEST portal, console and gateway hosts                                                                                 | ZAP, weekly                                                                       | Anonymous only: signed-in pages (BCSC, IDIR) aren't crawled, and the gateway API answers 401 without a token |

**Platform scanning:** the Gold platform's Red Hat Advanced Cluster Security (ACS) scans every running workload in the
`d62e77-*` namespaces, SDG's and the platform's images alike, against current advisories, so a vulnerability published
after a release shows up there too. The platform team runs ACS; findings are on the
[ACS dashboard](https://acs.developer.gov.bc.ca/main/dashboard) (confirmed 2026-12-14). The SDG team reviews the SDG
namespaces' findings there and triages them against the [SLAs](../SECURITY.md#vulnerability-triage-slas). Sysdig in `release.yml` is PROD alerting only, not scanning.

## SBOMs

- **Releases:** the release image scan attaches one CycloneDX SBOM per image, `<image>-<tag>.cdx.json`, to the GitHub
  release. They're generated from the exact image digests PROD deploys and kept for as long as the release exists.
  A rollback attaches them again (`--clobber`). Releases before this change have none.
- **Builds:** `bcgov/action-builder-ghcr` (`pr-open.yml`) runs Syft on every image it builds and uploads CycloneDX and
  SPDX SBOMs as the workflow artifact `sboms-<image>-<PR>`, kept 30 days. An image that wasn't rebuilt in a PR has none.
- **Provenance:** `pr-open.yml` grants `attestations: write` so the builder records build provenance for each image it
  builds.

## Exceptions

An exception is a finding the team accepts instead of fixing within the SLA. Each lives next to the tool that reports it,
with its reason, and is added through a reviewed PR, so a second developer approves it:

| Tool               | Where                                        | Today                                                                                              |
| :----------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| Trivy              | `.github/.trivyignore`                       | Misconfiguration rules only (KSV0125, KSV020/021, KSV011, KSV018, DS026), each explained. No CVEs. |
| ZAP                | `.zap/rules.tsv`                             | 6 IGNOREd rules, each with its reason                                                              |
| SonarCloud         | `sonar.issue.ignore.*` in `analysis.yml`     | 5 rule exclusions (e1–e5), each with its reason                                                    |
| CodeQL, Dependabot | Dismissal in the Security tab, with a reason | None dismissed                                                                                     |

A CVE accepted in `.github/.trivyignore` must carry an expiry, after which it blocks again, and the issue that tracks it:

```text
# <why it's accepted, e.g. not reachable from our code>; <issue link>
CVE-2026-12345 exp:2027-01-31
```

Use the [security triage issue template](../.github/ISSUE_TEMPLATE/security-triage.md) to record the decision.

## Clean scan record

Add a row after each release and whenever findings are cleared.

| Date       | CodeQL                                | Trivy (repo) | Trivy (release images)                                                                                                                                            | SonarCloud              | ZAP (TEST)                                                   | Dependabot | Secret scanning |
| :--------- | :------------------------------------ | :----------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------- | :----------------------------------------------------------- | :--------- | :-------------- |
| 2026-12-14 | 0 open (JS/TS and Actions, 0 results) | 0 open       | 0 fixable CRITICAL/HIGH in all 9 `:156` images (Trivy 0.77.0, run by hand before the first release scan; #156 fixed 14 HIGH per Node image and 4 per Caddy image) | Quality gate OK, 0 open | 0 new failures, 0 new warnings (run 48966740137, 2026-12-12) | 0 open     | 0 open          |

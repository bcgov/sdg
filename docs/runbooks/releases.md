# Releases

Operator runbook for PROD releases: checking a release is ready, cutting it, approving the deploy, checking PROD,
handling a failed deploy, rolling back and switching maintenance mode. The first release to an empty PROD has extra
steps before and after it: [First PROD deploy](./first-prod-deploy.md). Background:
[DEVELOPER.md](../../DEVELOPER.md#releases-optional) and [`release.yml`](../../.github/workflows/release.yml).

Everything below that deploys, publishes a release or changes a setting is done by a person with admin rights on the
repository. Automated agents only edit this runbook and the workflows, and run read-only checks.

## How a release works

PROD changes only through a published GitHub release; merges to `main` deploy TEST and stop there (`merge.yml`'s PROD
jobs are commented out). Publishing a release tagged `v*` runs `release.yml`:

1. **Initialize** finds the PR the release's commit was merged from and checks that every image tagged with that PR
   number exists in GHCR. Nothing is rebuilt: PROD runs the images `merge.yml` already deployed to TEST.
2. **Image Scan** runs Trivy on each image's digest and fails on a CRITICAL or HIGH vulnerability that has a fix,
   unless it's accepted in `.github/.trivyignore` ([exceptions](../devsecops.md#exceptions)). It attaches each image's
   CycloneDX SBOM (`<image>-<tag>.cdx.json`) to the release. A failed scan means no deploy.
3. **PROD Deploys** waits for a required reviewer's approval (the `prod` environment), signs the shared-ui manifest with
   PROD's key, then runs `helm upgrade --install` (15-minute timeout, `--rollback-on-failure`).
4. **Sysdig Monitor** syncs PROD's alerts (a no-op while `SYSDIG_API_TOKEN` is unset).
5. **Promote Images** tags the release's images `prod` in GHCR.

With the GoldDR warm standby set up (SDG-801, [backup runbook](./database-backup-restore.md#golddr-warm-standby)),
Initialize also reads PROD's signed marker and deploys the **active** site first, then the **standby** site at the same
image digests. While Gold is active, Gold's leg is the `prod` approval, as above; while GoldDR is active, an approval job
in `prod` comes first and Gold's standby leg asks again. A failed or skipped standby leg notifies CODEOWNERS and doesn't
fail the release; while GoldDR is active, Gold's leg stops at its guard on every release until failback, as expected. A
promote or failback in progress stops the release at Initialize: release after it ends.

The version is the tag. `package.json` versions stay `0.0.0`; nothing reads them.

## Rules

- **Release only a commit on `main` that was merged from a PR**, after its Merge run passed. A commit pushed straight to
  `main` has no PR images, and Initialize fails.
- **Tags start with `v`** (`v0.1.0`, `v1.4.2`): the `prod` environment accepts only `main` and `v*` tags.
- **Never run `helm rollback` by hand,** and never deploy PROD from a workstation. A Helm rollback restores an old,
  possibly expired shared-ui manifest ([shared-ui signing runbook](./shared-ui-signing.md)). Roll back with
  `release.yml` ([Roll back](#roll-back)).
- **One deploy at a time.** `release.yml` and `merge.yml` share a concurrency group; a release queues behind a running
  Merge.

## 1. Check the release is ready

```bash
git fetch origin
git log origin/main -1 --format='%h %s'                    # the commit you will release, with its (#PR) number
gh run list --workflow merge.yml --branch main -L 3       # its Merge run: TEST deploy and tests passed
gh release list -L 3                                       # the current PROD release
git log <current-tag>..origin/main --oneline              # what this release ships (all of main on the first one)
scripts/setup-environments.sh                              # PROD's settings: ends "All set: nothing to change."
```

- The Merge run for that exact commit is green. If a later commit is still running, release the green one by SHA.
- Read the changes since the last release for database migrations (`packages/database/migrations` for core-api's schema, `packages/bff-core/src/migrations` for the BFFs' sessions) and new
  settings. A migration runs during the deploy and is not undone by a rollback, so the previous release must still work
  with the new schema.
- A new GitHub variable, Vault key or Keycloak redirect URI that the release needs is set for `prod` first.

## 2. Cut the release

Pick the next version (semantic versioning: `feat` bumps the minor version, `fix` the patch, a breaking change the major
one; before 1.0, breaking changes bump the minor version). Release the commit you checked by SHA, so a merge landing in
the meantime is not included:

```bash
gh release create v0.2.0 --target <sha> --generate-notes
```

Or on GitHub: Releases > Draft a new release > Choose a tag > type `v0.2.0` (create on publish) > Target: the commit >
Generate release notes > Publish release.

## 3. Approve the deploy

```bash
gh run list --workflow release.yml -L 1
gh run watch <run-id>
```

The run pauses at **PROD Deploys** with "Waiting for review". Open the run on GitHub, select **Review deployments**,
tick `prod` and **Approve and deploy**. Only the `prod` environment's required reviewers can approve
(`scripts/setup-environments.sh --reviewers`). Initialize's summary lists the images and digests being deployed.

The deploy usually takes a few minutes; it can take up to 15 when pods are slow to become ready.

## 4. Check PROD

Set the hosts (replace the cluster if not on Gold):

```bash
PROD=https://sdg-prod.apps.gold.devops.gov.bc.ca
CONSOLE=https://sdg-prod-console.apps.gold.devops.gov.bc.ca
GATEWAY=https://sdg-prod-gateway.apps.gold.devops.gov.bc.ca
code() { curl -s -o /dev/null -w '%{http_code}\n' "$@"; }
```

| Check                                | Command                                                            | Maintenance off | Maintenance on             |
| ------------------------------------ | ------------------------------------------------------------------ | --------------- | -------------------------- |
| Portal (portal-web)                  | `code $PROD/`                                                      | 200             | 503 (the placeholder page) |
| Portal API, signed out (portal-api)  | `code $PROD/api/auth/me`                                           | 401             | 503                        |
| Shared UI manifest                   | `code $PROD/shared-ui/v1/manifest.json`                            | 200             | 200                        |
| Console, on the VPN (console-web)    | `curl -s $CONSOLE/ \| grep -o '<title>SDG Console</title>'`        | the title       | the title                  |
| Console API, on the VPN, signed out  | `code $CONSOLE/api/auth/me`                                        | 401             | 401                        |
| Console, off the VPN                 | `code $CONSOLE/`                                                   | 403             | 403                        |
| Gateway, outside the API             | `code $GATEWAY/`                                                   | 404             | 404                        |
| Gateway API, bad token (gateway-api) | `code -H 'Authorization: Bearer smoke' $GATEWAY/api/v1/gateway/me` | 401             | 503                        |

Then in the cluster:

```bash
oc get pods -n d62e77-prod                       # all Running and Ready, no restarts climbing
helm list -n d62e77-prod                         # sdg-prod deployed, the new revision
```

Sign in to the portal (BCSC) and the console (IDIR) once, and do one thing the release changed.

## If the deploy fails

The deploy rolls itself back: `--rollback-on-failure` restores the previous Helm revision, and the workflow re-signs its
shared-ui manifest. PROD keeps serving the previous release. On a first install there is nothing to go back to: see
[First PROD deploy](./first-prod-deploy.md#if-the-first-deploy-fails).

1. Read the failed step's log in the run, then the cluster: `oc get pods -n d62e77-prod`,
   `oc get events -n d62e77-prod --sort-by=.lastTimestamp | tail -30`, `oc logs <pod>`.
2. A transient failure (an image pull, a slow node): re-run the failed jobs from the run page, or dispatch the same tag
   (`gh workflow run release.yml --ref <tag>`).
3. A defect in the release: fix it in a PR, merge it, and cut a new release. Never move or reuse a published tag.

### If the image scan fails

The scan job's log lists each finding with its fixed version. PROD was not touched.

1. Fix it: let Renovate (or a PR) move the dependency or base image to the fixed version, merge, and cut a new release.
   This is the default, within [SECURITY.md](../../SECURITY.md#vulnerability-triage-slas)'s windows.
2. Or accept it, when it can't be fixed in time and isn't exploitable in SDG: add it to `.github/.trivyignore` with its
   reason, the triage issue and an `exp:` date ([exceptions](../devsecops.md#exceptions)), merge, and cut a new release.
3. Then add a row to the [clean scan record](../devsecops.md#clean-scan-record).

## Roll back

Redeploy an earlier release's images with a freshly signed shared-ui manifest:

```bash
gh workflow run release.yml --ref <earlier-tag>
gh run list --workflow release.yml -L 1             # then approve it, as in step 3
```

The earlier release's images are scanned again first, against today's advisories, so a rollback can be refused. If
PROD can't wait for a fix, the approver can deploy without the scan:

```bash
gh workflow run release.yml --ref <earlier-tag> -f skip_scan=true
```

It still waits for the `prod` approval. Record why in the incident, and release a fix as soon as possible.

A rollback does not undo database migrations: the earlier release runs on the newer schema. If that won't work, fix
forward with a new release instead. Releases cut before the signed shared-ui can't be rolled back to. Once GoldDR is set
up, roll back only to releases that include the site-aware deploys (SDG-801): an older tag runs its own workflows, which
don't read the marker and would deploy Gold whatever site is active.

## Maintenance mode

PROD's edge reads `MAINTENANCE_MODE` (the `prod` environment's variable) at deploy time. Unset means **on** for PROD:
the portal shows the placeholder and portal and gateway `/api` answer 503; the console is never affected. To change it,
set the variable and redeploy the current release:

```bash
gh variable set MAINTENANCE_MODE --env prod --body false    # or true
gh workflow run release.yml --ref <current-tag>             # approve it, then check (step 4)
```

The next release keeps whatever the variable says, so set it back when the maintenance is over.

## Release log

Releases and their notes are on GitHub (`gh release list`); the deploy record is each `release.yml` run.

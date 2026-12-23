# Importing the portal's first services

Operator runbook for bringing the 29 services the portal used to list from a fixed file into the console, once per
environment. In PROD they arrive as drafts, so residents see none of them until someone checks and publishes each one. In
TEST the import also publishes the complete ones, so there is something to try.
Background: [architecture](../architecture.md#services), [access-control](../access-control.md).

The import and every publishing step below are done by a person. Automated agents only edit this runbook.

## Before you start

- The environment runs a release that has the services tables, and you hold console admin there.
- The team has approved the B.C. lists (`apps/core-api/src/code-lists/`) and the starting organizations (Platform →
  Organizations). The organizations came from the BC Public Bodies Registry, plus seven added by hand: District of
  Saanich, EducationPlannerBC, Island Health, Provincial Health Services Authority, Public Guardian and Trustee of
  British Columbia, Service Canada and Vancouver Coastal Health.
- **The portal's list of services is empty until the first one is published.** In PROD, do this runbook while the
  portal is still behind maintenance mode.

## 1. Create the platform team's workspace

In the console, create a workspace for the platform team (workspace switcher → Create workspace), or pick the one it
already has. Open it and copy its id from the address: `/w/<workspace id>/overview`.

## 2. Run the import

In an OpenShift namespace, using a core-api pod's settings:

```bash
oc exec -n <plate>-<env> deploy/<release>-core-api -c core-api -- \
  node --env-file=/vault/secrets/core-api.env dist/import-services.js \
  --workspace <workspace id> --operator <your IDIR username> --reason "<ticket>: import the portal's services"
```

**In TEST, add `--publish`.** It also publishes every service that has all it needs, 21 of the 29. The other eight stay
drafts until someone answers what is missing. Don't use it in PROD: nobody at the responsible organizations has checked
the content. Decide before the first run, because a later run skips every service that is already there and publishes
none of them.

On the local stack:

```bash
podman compose exec -T core-api sh -c 'cd apps/core-api && exec node dist/import-services.js "$@"' import-services \
  --workspace <workspace id> --operator "$USER" --reason 'local development'
```

It prints one line per service and ends `Created 29 drafts, skipped 0.` With `--publish` it ends
`Created 8 drafts, published 21, skipped 0.` All 29 are created together or not at all.

| Exit code | Meaning                                                                                   |
| :-------- | :---------------------------------------------------------------------------------------- |
| 0         | Imported, or nothing was left to import                                                   |
| 1         | Nothing imported: no such workspace, an archived one, or the database couldn't be reached |
| 2         | Nothing imported: an argument is missing or malformed; `--help` lists them                |

Running it again is safe. It skips any service that exists or has any history, in any workspace, so a draft someone
deleted never comes back.

## 3. Hand the services over

In TEST this is optional: the published services can be edited and published again like any other.

Each draft was filled in from official web pages in December 2026, and nobody at the responsible organizations has checked
it. [services-import-sources](services-import-sources.md) lists, for each service, the pages its content came from, its
suggested organization, and what a person still has to confirm. Check the draft against that list before publishing.
Related services are left empty, since only a published service can be one. For each one, the platform team does one of these:

- **Moves it** to the workspace of the team that runs the service (the service's page → Move). That team completes
  and publishes it.
- **Completes and publishes it** itself. This includes every service whose own staff can't sign in to the console, such
  as a federal or municipal one: it stays in the platform team's workspace, and that team keeps its guide accurate.
- **Deletes it**, if the portal shouldn't list it. This works only for a service that was never published.

A service can be published once its description, responsible organization, audience, ways to access it, eligibility,
documents and cost are filled in. "None" and "It depends" are answers for the last three.

## 4. Check

1. Publish at least one service before residents can reach the portal.
2. In a private window, signed out, open the portal's Services page. The published service is listed, its guide opens,
   and no draft is listed.

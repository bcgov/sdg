# Importing the portal's first services

Operator runbook for bringing the 29 services the portal used to list from a fixed file into the console, once per
environment. They arrive as drafts, so residents see none of them until someone completes and publishes each one.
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

On the local stack:

```bash
podman compose exec -T core-api sh -c 'cd apps/core-api && exec node dist/import-services.js "$@"' import-services \
  --workspace <workspace id> --operator "$USER" --reason 'local development'
```

It prints one line per service and ends `Created 29 drafts, skipped 0.` All 29 are created together or not at all.

| Exit code | Meaning                                                                                   |
| :-------- | :---------------------------------------------------------------------------------------- |
| 0         | Imported, or nothing was left to import                                                   |
| 1         | Nothing imported: no such workspace, an archived one, or the database couldn't be reached |
| 2         | Nothing imported: an argument is missing or malformed; `--help` lists them                |

Running it again is safe. It skips any service that exists or has any history, in any workspace, so a draft someone
deleted never comes back.

## 3. Hand the services over

Each draft has only a name, a description and its web addresses. For each one, the platform team does one of these:

- **Moves it** to the workspace of the team that runs the service (the service's page → Move). That team completes
  and publishes it.
- **Completes and publishes it** itself. This includes every service whose own staff can't sign in to the console, such
  as a federal or municipal one: it stays in the platform team's workspace, and that team keeps its guide accurate.
- **Deletes it**, if the portal shouldn't list it. This works only for a service that was never published.

A service can be published once its description, responsible organization, audience, ways to access it, eligibility,
documents and cost are filled in. "None" and "It depends" are answers for the last three.

### Responsible organizations to confirm

The import leaves the responsible organization empty, because the old list didn't name one. These are suggestions from
each service's name, description and address, not confirmed by the organizations. Whoever completes a draft confirms its
organization first.

| Service                                                       | Suggested organization                                                                                                                        |
| :------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| AccessMyHealth                                                | Provincial Health Services Authority and Vancouver Coastal Health; its description also names Providence Health Care, which isn't in the list |
| BC Parks Day-Use Pass                                         | Ministry of Environment and Parks                                                                                                             |
| BC Registries                                                 | Ministry of Citizens' Services                                                                                                                |
| Billing & Payment Services                                    | Ministry of Finance                                                                                                                           |
| Canada Revenue Agency - CRA Account                           | Canada Revenue Agency                                                                                                                         |
| Change your address                                           | Ministry of Citizens' Services                                                                                                                |
| Court Services Online                                         | Ministry of Attorney General                                                                                                                  |
| Digital Building Permit                                       | Ministry of Housing and Municipal Affairs                                                                                                     |
| EducationPlannerBC                                            | EducationPlannerBC                                                                                                                            |
| Evacuee Registration and Assistance                           | Ministry of Emergency Management and Climate Readiness                                                                                        |
| Health Career Access Program                                  | Ministry of Health                                                                                                                            |
| Health Gateway                                                | Ministry of Health                                                                                                                            |
| ICBC Online Services                                          | Insurance Corporation of British Columbia                                                                                                     |
| Island Health - MyHealth                                      | Island Health                                                                                                                                 |
| Land Title and Survey Authority                               | BC Land Title and Survey Authority                                                                                                            |
| Ministry of Education Student Access                          | Ministry of Education and Child Care                                                                                                          |
| My BC Housing                                                 | BC Housing Management Commission                                                                                                              |
| My Service Canada Account                                     | Service Canada                                                                                                                                |
| Natural Resources Permit Connect Service                      | Ministry of Water Land and Resource Stewardship                                                                                               |
| Online Employment Services                                    | Ministry of Social Development and Poverty Reduction                                                                                          |
| Personal Freedom of Information Request                       | Ministry of Citizens' Services                                                                                                                |
| Public Guardian and Trustee: Private Committee Online Service | Public Guardian and Trustee of British Columbia                                                                                               |
| Public Guardian and Trustee: Referrals                        | Public Guardian and Trustee of British Columbia                                                                                               |
| Saanich LIFE Application                                      | District of Saanich                                                                                                                           |
| ServiceBC - Book an Appointment                               | Ministry of Citizens' Services                                                                                                                |
| Special Event Permits Online                                  | Ministry of Public Safety and Solicitor General                                                                                               |
| StudentAid BC                                                 | Ministry of Post-Secondary Education and Future Skills                                                                                        |
| WILD                                                          | Ministry of Water Land and Resource Stewardship                                                                                               |
| WorkSafeBC                                                    | WorkSafeBC                                                                                                                                    |

## 4. Check

1. Publish at least one service before residents can reach the portal.
2. In a private window, signed out, open the portal's Services page. The published service is listed, its guide opens,
   and no draft is listed.

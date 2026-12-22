# Secrets rotation and access review

How to rotate SDG's application secrets and deploy tokens, and when to rotate them after an [access review](./access-review.md). The inventory
of every key and certificate is in [`data-at-rest.md`](../data-at-rest.md#keys-and-certificates). Backup passphrases and
S3 keys rotate as in the [backup runbook](./database-backup-restore.md#rotation); shared-ui signing keys as in the
[signing runbook](./shared-ui-signing.md#key-rotation-and-compromise).

Who: a person with access to the namespace and Vault. Never an automated agent: these steps change Vault, OpenShift and
GitHub settings.

## Schedule

Rotate each secret below:

- **yearly**, at the same time as the backup passphrases;
- **at once** if it may have been exposed (in a log, a chat, a screenshot or a commit);
- **when someone who could read it leaves the team**.

Record every rotation in the [log](#rotation-log).

Vault commands below use `VAULT_ADDR=https://vault.developer.gov.bc.ca`, `vault login -namespace="<vault namespace>"
-method=oidc`, and the role as the mount: `<plate>-nonprod` for TEST (paths `test/portal-api`, `test/console-api` when
TEST has its own, `openfga` or `OPENFGA_VAULT_SECRET_PATH`) and `<plate>-prod` for PROD (paths `portal-api`,
`console-api`, `openfga`). Values never go on the command line:
`=-` reads them from stdin.

## SESSION_SECRET

Signs the session cookie and keys the stored-session encryption (portal-api and console-api each have their own).
Rotating it signs everyone out of that BFF, so do it outside business hours.

```bash
openssl rand -base64 48 | vault kv patch -namespace="<vault namespace>" -mount="<role>" portal-api SESSION_SECRET=-
oc rollout restart deployment/<release>-portal-api -n <plate>-<env>
oc rollout status deployment/<release>-portal-api -n <plate>-<env>
```

Repeat with `console-api`. The Vault Agent reads the secret only at pod start, so the restart is what applies it.

Check: sign in on the portal (and the console); an existing browser session lands on sign-in once, as expected.

## KEYCLOAK_CLIENT_SECRET

The confidential client's secret, issued by BC Gov SSO. Sign-ins fail from the moment the old secret is regenerated
until the BFF restarts, so do the steps back to back, outside business hours.

1. In the BC Gov SSO request for the client (`KEYCLOAK_CLIENT_ID` for portal-api, `KEYCLOAK_CONSOLE_CLIENT_ID` for
   console-api), regenerate the client secret for the environment and copy it.
2. Store it and restart:

   ```bash
   vault kv patch -namespace="<vault namespace>" -mount="<role>" portal-api KEYCLOAK_CLIENT_SECRET=-
   oc rollout restart deployment/<release>-portal-api -n <plate>-<env>
   ```

3. Check: sign in. A `401` or `invalid_client` in the BFF's logs means Vault holds a different secret from the client.

## OPENFGA_PRESHARED_KEY

The key core-api sends with every call to OpenFGA, in Vault at `<role>/openfga`; both core-api and OpenFGA read it at pod
start. Whoever holds it can change any role from inside the namespace
([privileged access](../privileged-access.md#granting-console-admin-outside-the-console)). OpenFGA accepts two keys at
once, `OPENFGA_PRESHARED_KEY` and `OPENFGA_PRESHARED_KEY_PREVIOUS`, so the rotation needs no outage. Do the steps in
order: a core-api pod that starts with the new key before OpenFGA accepts it answers 503 to every request that needs a
role.

1. Keep the current key as the previous one, then store a new current key:

   ```bash
   vault kv get -namespace="<vault namespace>" -mount="<role>" -field=OPENFGA_PRESHARED_KEY openfga \
     | tr -d '\n' | vault kv patch -namespace="<vault namespace>" -mount="<role>" openfga OPENFGA_PRESHARED_KEY_PREVIOUS=-
   openssl rand -base64 48 | tr -d '\n' \
     | vault kv patch -namespace="<vault namespace>" -mount="<role>" openfga OPENFGA_PRESHARED_KEY=-
   ```

2. Restart OpenFGA, which now accepts both keys, then core-api, which now sends the new one:

   ```bash
   oc rollout restart deployment/<release>-openfga -n <plate>-<env>
   oc rollout status deployment/<release>-openfga -n <plate>-<env>
   oc rollout restart deployment/<release>-core-api -n <plate>-<env>
   oc rollout status deployment/<release>-core-api -n <plate>-<env>
   ```

3. Drop the previous key (`put` replaces the whole secret, keeping only the current key) and restart OpenFGA again:

   ```bash
   vault kv get -namespace="<vault namespace>" -mount="<role>" -field=OPENFGA_PRESHARED_KEY openfga \
     | tr -d '\n' | vault kv put -namespace="<vault namespace>" -mount="<role>" openfga OPENFGA_PRESHARED_KEY=-
   oc rollout restart deployment/<release>-openfga -n <plate>-<env>
   oc rollout status deployment/<release>-openfga -n <plate>-<env>
   ```

PR environments share `<plate>-nonprod/openfga`: restart every open PR's `openfga` and `core-api` in `<plate>-dev` at
steps 2 and 3 too, or redeploy them.

Check: sign in to the console and open a page; core-api's logs show no `OpenFGA could not answer` warnings.

## OC_TOKEN (deploy token)

The long-lived token of the `github-actions` service account in each namespace (`github-actions-token`), copied to
GitHub by `scripts/setup-environments.sh`. Deploys to that environment fail between steps 1 and 3, so pick a time
without merges or releases.

```bash
oc delete secret github-actions-token -n <plate>-<env>          # 1. revokes the old token
scripts/setup-openshift.sh --plate <plate> --apply               # 2. creates a new token Secret
scripts/setup-environments.sh --plate <plate> --apply            # 3. copies it to the GitHub secret
```

Check: re-run the environment's last deploy (`gh run rerun <run id>`) or wait for the next one.

`OC_TOKEN_SHARED_UI` follows the [signing runbook](./shared-ui-signing.md#rotating-the-re-signers-openshift-token).

## SYSDIG_API_TOKEN

Belongs to the team manager who copied it (a `ROLE_TEAM_MANAGER` member of the `SysdigTeam` CR in `<plate>-tools`).
The manager resets it in Sysdig Monitor (**Settings → User Profile → Sysdig Monitor API Token**, with the team
selected), then `gh secret set SYSDIG_API_TOKEN --env prod`. Replace it the same way when that person leaves the team.

## Access review (quarterly)

Who can read the backup keys, and every other privileged access, is reviewed quarterly with the
[access review runbook](./access-review.md). Rotate here whatever a person removed by that review could read.

## Audit trail

Vault and OpenShift API audit logs, which record reads of the backup passphrases and S3 keys, are held by BC Gov
Platform Services under the platform's retention; OCIO holds Object Storage access logs. To get an extract for an
incident or an assessment, ask Platform Services on their Microsoft Teams channel (Vault, OpenShift) or OCIO (Object
Storage), naming the namespace, the Vault paths and the period. Every real restore is recorded in the backup runbook's
run-through log.

## Rotation log

| Date | Environment | What | By  | Notes |
| ---- | ----------- | ---- | --- | ----- |

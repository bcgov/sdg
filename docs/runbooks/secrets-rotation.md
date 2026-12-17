# Secrets rotation and access review

How to rotate SDG's application secrets and deploy tokens, and when to rotate them after an [access review](./access-review.md). The inventory
of every key and certificate is in [`data-at-rest.md`](../data-at-rest.md#keys-and-certificates). Backup passphrases and
S3 keys rotate as in the [backup runbook](./database-backup-restore.md#rotation); shared-ui signing keys as in the
[signing runbook](./shared-ui-signing.md#key-rotation-and-compromise); GoldDR's certificates, keys and tokens as
[below](#golddr-keys-and-tokens).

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
TEST has its own) and `<plate>-prod` for PROD (paths `portal-api`, `console-api`). Values never go on the command line:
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

## GoldDR keys and tokens

With the GoldDR warm standby set up (SDG-801, [backup runbook](./database-backup-restore.md#golddr-warm-standby)), per
target:

| What                                                                                         | Lifetime                    | Rotate                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Postgres CA (one per target; private key offline, [asset register](../asset-register.md))    | 5 years                     | A new CA with a dual-CA bundle, on both clusters ([TLS certificates](./database-backup-restore.md#tls-certificates), Rotating the CA), before it expires or at once if its key may be exposed                                                                                                         |
| Postgres server and replication certificates, tunnel server and client certificates          | 1 year                      | Yearly with the rest of this page: new leaves from the same CA, Vault, then the Secrets on both clusters (TLS certificates, Renewing). Check expiry with `oc get secret <release>-pg-tunnel-tls -o jsonpath='{.data.server\.crt}' \| base64 -d \| openssl x509 -noout -enddate` (likewise the others) |
| `DR_STATE_SIGNING_KEY` (`<target>-failover`), public half in `DR_STATE_PUBLIC_KEYS_<TARGET>` | Until rotated               | Yearly, or at once if exposed: a new pair; put both public keys in the variable, the new private key in the secret, deploy both sites (the gates and agents read the public keys from the release), and drop the old public key once a run has written a marker with the new one                      |
| `DR_STATE_DEPLOY_KEY` (`<target>-failover`), deploy key `dr-state <target>`                  | Until rotated               | Yearly, or at once if exposed: `gh repo deploy-key delete` the old one, add a new one with `--allow-write`, `gh secret set` it                                                                                                                                                                        |
| `OC_TOKEN_GOLD`, `OC_TOKEN_GOLDDR` (`<target>-failover`; `github-actions` tokens)            | Until its Secret is deleted | As [OC_TOKEN](#oc_token-deploy-token) on each cluster; `scripts/setup-environments.sh --dr` (on Gold) and `--cluster golddr` (on GoldDR) copy them                                                                                                                                                    |
| `OC_TOKEN_GOLD`, `OC_TOKEN_GOLDDR` (`<target>-dr-monitor`; `dr-monitor-token`)               | Until its Secret is deleted | Likewise, deleting `dr-monitor-token`; they can only read the PostgresCluster and the dr-agent's status                                                                                                                                                                                               |
| `OC_TOKEN` on `test-dr` and `prod-dr`, `OC_TOKEN_SHARED_UI` on `prod-dr-resign` (GoldDR)     | Until its Secret is deleted | As OC_TOKEN and the [re-signer's](./shared-ui-signing.md#rotating-the-re-signers-openshift-token), logged in to GoldDR, with `--cluster golddr`                                                                                                                                                       |

Rotate a GoldDR token while neither DR Promote nor DR Failback is running. `prod-dr` and `prod-dr-resign` hold copies
of PROD's shared-ui signing key and Keycloak variables: rotating those means re-running `scripts/setup-environments.sh
--cluster golddr --apply` to copy the new values.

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

# Database backup and restore

Operator runbook for SDG's Postgres backups (SDG-758) and the GoldDR warm standby (SDG-801): what is backed up and how
often, first-time setup, checking backups and the standby, restoring, promoting GoldDR and failing back, rotating the
keys, and the restore run-through log. Background: `charts/postgres` (values and
`templates/postgrescluster.yaml`) and [docs/architecture.md](../architecture.md).

Everything below that changes a setting, a Secret or a database is done by a person with access to the namespace and
Vault. Automated agents only edit this runbook, the charts and the setup scripts, and run the scripts without `--apply`.

## What is backed up

Every TEST and PROD release (`sdg-test`, `sdg-prod`) runs a Crunchy PGO `PostgresCluster` (`<release>-postgres`) with
pgBackRest. PR environments are throwaway and have no backups (`postgres.backups.enabled: false`).

| Repo    | Where                                                               | Retention                        | Encryption               |
| ------- | ------------------------------------------------------------------- | -------------------------------- | ------------------------ |
| `repo1` | PVC in the release's namespace (`<release>-postgres-repo1`)         | 2 full backups (about 1–2 weeks) | pgBackRest `aes-256-cbc` |
| `repo2` | OCIO Object Storage (S3), off the cluster, at `/<release>-postgres` | 35 days of full backups          | pgBackRest `aes-256-cbc` |

- **Schedule (UTC):** repo1 full every Sunday 09:00 and differential Monday–Saturday 09:00 (01:00 or 02:00 Pacific);
  repo2 the same an hour later (pgBackRest backs up one repo at a time). PGO runs them as Jobs
  (`postgres.backups.schedules`, `postgres.backups.s3.schedules`).
- **WAL:** archived continuously to both repos; Postgres switches segments at least every 5 minutes
  (`archive_timeout` 300 s), so any moment in the retention window can be restored (point-in-time recovery).
- **Encryption:** pgBackRest encrypts before writing, so the PVC and the bucket only ever hold ciphertext. The
  passphrases and the S3 keys live in Vault and, for PGO, in the Secret `<release>-postgres-pgbackrest` (key `s3.conf`),
  never in GitHub or the chart.
- **Standby (PROD):** `replicas: 2`. Patroni promotes the standby when the primary's pod or node is lost; no restore.
- **GoldDR (TEST and PROD, once DR is enabled):** a read-only copy of the release on GoldDR, Gold's fallback cluster in
  Calgary, streams from Gold within seconds and falls back to repo2 when streaming stops. A person promotes it when Gold
  is lost ([D](#d-promote-golddr-when-gold-is-lost)) and moves the role back once Gold is healthy
  ([E](#e-fail-back-to-gold)). See [GoldDR warm standby](#golddr-warm-standby).

### RPO and RTO

| Objective | Target              | How                                                                                                                                                                                                             |
| --------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPO       | 5 min               | WAL archived at least every 5 minutes to both repos. Losing the primary in PROD loses at most the transactions not yet streamed to the standby.                                                                 |
| RTO       | 1 h, business hours | Pod or node loss (PROD): automatic failover, under a minute. Data loss, corruption or a lost namespace: a restore below, by the on-call developer. Measured in the [run-through log](#restore-run-through-log). |

**Gold lost (GoldDR set up):** promoting GoldDR ([D](#d-promote-golddr-when-gold-is-lost)) loses only what hadn't
reached it: seconds while it streams, at most `archive_timeout` (5 minutes) when streaming had already fallen back to
repo2, and nothing when Gold still answers and the run drains it first. RTO counts from the approval, which is a person's
decision ([invocation criteria](#when-to-promote)). Promoting with OCIO down loses whatever hadn't streamed, which the
run reports.

Outside business hours there is no on-call rota yet; the RTO counts from when the team is reached.

## Rules

- **Never lose a passphrase.** A backup can't be decrypted without its repo's passphrase. Vault is the record; don't
  delete or overwrite a Vault version while any backup made with it is still within retention.
- **Passphrases never sit with the backups.** Not in the bucket, not in a ConfigMap, not in the repository.
- **A repo's cipher can't change once it holds backups.** Rotating a passphrase means a new repo path (below).
- **Restore into a scratch cluster first** unless the live data is already gone: a restore in place replaces the
  database.

## First-time setup

Do this for TEST before the PR that adds encrypted backups merges (the merge deploys TEST, and the deploy stops without
the Secret), and for PROD before its first release with them. `<plate>` is the license plate (for example `d62e77`);
`<role>` is `<plate>-nonprod` for TEST and `<plate>-prod` for PROD, which is also the Vault KV mount;
`<vault namespace>` is the team's Vault namespace (the platform's shared one, `platform-services`, when the team has
none of its own); `<vault path>` is the secret's path in that mount: `test/pgbackrest` for TEST (PRs share
the nonprod mount) and `pgbackrest` for PROD.

1. **Check the endpoint is reachable from the cluster.** The Postgres NetworkPolicy allows HTTPS out of the cluster to
   any address outside the private ranges. Resolve the Object Storage endpoint (`dig +short <endpoint>`); if it resolves
   to a private address (10.x, 172.16–31.x, 192.168.x), set `postgres.networkPolicy.externalEgress` in
   `charts/sdg/values-<env>.yaml` to that address's CIDR and port in a PR first.

2. **Store the passphrases and S3 keys in Vault** (logged in with
   `vault login -namespace="<vault namespace>" -method=oidc`, `VAULT_ADDR=https://vault.developer.gov.bc.ca`; values never
   go on the command line, so they stay out of shell history):

   ```bash
   vault kv put -namespace="<vault namespace>" -mount="<role>" "<vault path>" \
     REPO1_CIPHER_PASS="$(openssl rand -base64 48)" \
     REPO2_CIPHER_PASS="$(openssl rand -base64 48)"
   # paste each key, then Ctrl-D
   vault kv patch -namespace="<vault namespace>" -mount="<role>" "<vault path>" S3_KEY=-
   vault kv patch -namespace="<vault namespace>" -mount="<role>" "<vault path>" S3_KEY_SECRET=-
   ```

   Run the `put` only once per environment: it replaces the whole secret, so a second run makes new passphrases that
   no existing backup was made with (KV v2 keeps the old version, but don't rely on it). Use `patch` for any later
   change. Check it with `vault kv get -namespace="<vault namespace>" -mount="<role>" "<vault path>"` (it prints the
   values, so not on a shared screen).

3. **Create or update the Secret PGO reads**, from Vault, straight into OpenShift (`oc login` to the cluster first;
   safe to re-run, it replaces the Secret's contents):

   ```bash
   vault kv get -format=json -namespace="<vault namespace>" -mount="<role>" "<vault path>" | jq -r '.data.data |
     "[global]\nrepo1-cipher-pass=\(.REPO1_CIPHER_PASS)\nrepo2-cipher-pass=\(.REPO2_CIPHER_PASS)\nrepo2-s3-key=\(.S3_KEY)\nrepo2-s3-key-secret=\(.S3_KEY_SECRET)"' \
     | oc create secret generic <release>-postgres-pgbackrest -n <plate>-<env> --from-file=s3.conf=/dev/stdin \
         --dry-run=client -o yaml | oc apply -f -
   ```

   Check it without printing the values: expect `[global]` and the four keys, each `set`. A `MISSING` one means Vault
   lacks that key (or the `vault kv get` failed and `jq` wrote `null`); fix Vault and run the step again.

   ```bash
   oc get secret <release>-postgres-pgbackrest -n <plate>-<env> -o jsonpath='{.data.s3\.conf}' | base64 -d \
     | awk -F= '/=/ { print $1 ": " (($2 == "" || $2 == "null") ? "MISSING" : "set") } !/=/ { print }'
   ```

4. **Set the GitHub variables** on the environment (`test` or `prod`); none of them is secret:

   ```bash
   gh variable set PGBACKREST_S3_ENDPOINT --env <env> --body <endpoint host>
   gh variable set PGBACKREST_S3_BUCKET --env <env> --body <bucket>
   # Optional: PGBACKREST_S3_REGION (default us-east-1), PGBACKREST_S3_PATH (default /<release>-postgres)
   ```

5. **TEST only, once: empty repo1.** TEST's repo1 already holds an unencrypted backup, and pgBackRest can't add an
   encrypted one to it. Before the merge, in the repo host:

   ```bash
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest stop --stanza=db
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest stanza-delete --stanza=db --repo=1 --force
   ```

   After the deploy, undo the stop (pgBackRest runs nothing in the repo host while it is in place, backups included)
   and look at the repos:

   ```bash
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest start --stanza=db
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest info --stanza=db
   ```

   Only if repo1's stanza is reported missing, create it from the primary, where PGO runs it, and run `info` again
   (expect repo1 `status: ok`, `cipher: aes-256-cbc`, no backups until step 7):

   ```bash
   primary="$(oc get pods -n <plate>-test -o name \
     -l postgres-operator.crunchydata.com/cluster=sdg-test-postgres,postgres-operator.crunchydata.com/role=master)"
   oc exec -n <plate>-test "$primary" -c database -- pgbackrest stanza-create --stanza=db --repo=1
   ```

6. **Preview** with `scripts/setup-environments.sh` (no `--apply`): the `PGBACKREST_S3_*` variables (prod) and
   `secret/<release>-postgres-pgbackrest` should say `ok`.

7. **After the deploy, take a first full backup** of each repo instead of waiting for Sunday, then
   [check](#checking-backups) both repos:

   ```bash
   for repo in repo1 repo2; do
     id="$(date +%s)"
     oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge \
       -p "{\"spec\":{\"backups\":{\"pgbackrest\":{\"manual\":{\"repoName\":\"${repo}\",\"options\":[\"--type=full\"]}}}}}"
     oc annotate postgrescluster <release>-postgres -n <plate>-<env> --overwrite \
       postgres-operator.crunchydata.com/pgbackrest-backup="$id"
     # PGO starts the Job a few seconds after the annotation: wait for it to take this one, then for it to finish.
     until [ "$(oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest.manualBackup.id}')" = "$id" ]; do sleep 2; done
     until [ "$(oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest.manualBackup.finished}')" = true ]; do sleep 5; done
     oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath="${repo}: {.status.pgbackrest.manualBackup}{'\n'}"
   done
   ```

## Checking backups

```bash
oc exec -n <plate>-<env> <release>-postgres-repo-host-0 -c pgbackrest -- pgbackrest info
```

Expect, for `stanza: db`, `status: ok`, `cipher: aes-256-cbc`, both repos listed, a full backup no older than 7 days,
a differential no older than 1 day, and a WAL archive range ending within the last few minutes. Also:

- `oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest}'`: each repo has
  `stanzaCreated: true`, and the scheduled backups' last runs succeeded.
- `oc get jobs -n <plate>-<env> -l postgres-operator.crunchydata.com/pgbackrest-cronjob`: no failed Jobs.
- `oc exec <primary pod> -c database -- psql -c 'select * from pg_stat_archiver'`: `failed_count` not growing.
  A failing archive keeps WAL on the data volume until it fills; fix it the same day.

Check weekly until backup alerting exists (a follow-up for the observability stack).

## GoldDR warm standby

SDG-801; decisions in ADR 0002. Each target (TEST, PROD) has a second copy of its release on GoldDR, in the same
namespace name, at `https://<release>.apps.golddr.devops.gov.bc.ca` (and `-console`, `-gateway`). One site is
**active** and serves residents; the other is its **standby**: its PostgresCluster is a Patroni standby cluster
following the active site's leader, its APIs and web apps are scaled to zero, and its edge shows the maintenance
placeholder. shared-ui keeps running on the standby, so its manifest stays signed.

- **The marker** decides which site is active: `<target>.json` on the protected `dr-state` branch, signed with a key
  only the `<target>-failover` environment holds (`scripts/dr-state.sh`). Only DR Promote and DR Failback write it.
  Releases and merges read it and deploy the active site first, then the standby at the same image digests; a failed
  standby leg notifies and doesn't fail the release.
- **The fence:** each API waits in its `dr-gate` initContainer until the marker names its own site, and each site's
  `<release>-dr-agent` CronJob shuts its database down, scales its APIs to zero and turns maintenance on whenever the
  marker names the other site and its own database isn't a standby. A Gold that comes back on its own after a promotion
  therefore can't take writes once it reads the marker. Residual: a Gold that residents can reach but GitHub and GoldDR
  can't isn't fenced until it can read the marker (ADR 0002).
- **Replication** runs through `<release>-pg-tunnel`, an mTLS HAProxy tunnel on each site, behind one
  TransportServerClaim on Gold (`<release>-pg-tunnel-xc`, cross-cluster through the F5). The F5 reaches the tunnel,
  never Postgres: only the tunnel's client certificate from the target's CA gets a connection through. Postgres's own
  TLS runs inside it, with certificates from the same CA ([TLS](#tls-certificates)).
- **Detection** (`dr-checks.yml`): an outage probe of Gold every 10 minutes, a lag check every 15 and, while GoldDR is
  active, an hourly ready-to-fail-back check. Each notifies CODEOWNERS.
- **Reduced protection while GoldDR is active:** GoldDR runs one database instance, so a pod or node loss there means a
  restart, not a failover; its backups go to its own repo1 and to repo2's new generation. Gold's standby leg in each
  release stops at its guard and notifies until failback rebuilds Gold; that alert is expected.

### First-time setup (GoldDR)

For TEST first, then PROD after TEST's rehearsal (U14). Each step is done by a person; the setup scripts preview
without `--apply`. `<target>` is `test` or `prod`, `<release>` `sdg-<target>`.

1. **TLS certificates** for the target, and the switch to them on Gold: [TLS certificates](#tls-certificates). Set
   `POSTGRES_CUSTOM_TLS=true` on `<target>` only after the Secrets exist on Gold.
2. **GoldDR's namespace:** logged in to GoldDR, `scripts/setup-openshift.sh --cluster golddr` (deploy, re-sign,
   `dr-agent` and `dr-monitor` accounts); logged in to Gold, `scripts/setup-openshift.sh --dr` (Gold's `dr-agent` and
   `dr-monitor` accounts).
3. **Secrets on GoldDR**, logged in to GoldDR: the pgBackRest Secret exactly as Gold's, from the same Vault path
   ([First-time setup](#first-time-setup), step 3: GoldDR's standby reads Gold's repo2 with Gold's repo2 cipher
   pass), and the TLS and tunnel Secrets ([TLS certificates](#tls-certificates), step 4).
4. **The marker's keys**, on a trusted workstation, per target. Neither private key is kept after it is stored:

   ```bash
   umask 077 && cd "$(mktemp -d)"
   openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out signing.pem
   openssl pkey -in signing.pem -pubout -out signing.pub
   ssh-keygen -q -t ed25519 -N '' -C 'dr-state <target>' -f deploy
   gh secret set DR_STATE_SIGNING_KEY --env <target>-failover < signing.pem
   gh secret set DR_STATE_DEPLOY_KEY --env <target>-failover < deploy
   gh variable set DR_STATE_PUBLIC_KEYS_<TARGET> < signing.pub   # TEST or PROD; several PEM keys during a rotation
   gh repo deploy-key add deploy.pub --allow-write --title 'dr-state <target>'
   cd - && rm -rf "$OLDPWD"
   ```

   A lost key is replaced by a new pair: keep both public keys in the variable until the next marker write.

5. **GitHub environments and rulesets:** the `prod` reviewers must be one team (`scripts/setup-environments.sh
   --reviewers <org>/<team>`). Then, logged in to GoldDR, `scripts/setup-environments.sh --cluster golddr`
   (`<target>-dr`, `prod-dr-resign`, GoldDR's half of `<target>-failover` and `<target>-dr-monitor`); logged in to Gold,
   `scripts/setup-environments.sh --dr` (Gold's halves, `prod-failover`'s reviewers, the marker's keys); and
   `scripts/setup-github.sh --dr` (the `dr-state` and `release-tags` rulesets). Preview each, then `--apply`.
6. **Register GoldDR's Keycloak redirect URIs** for the target's portal and console clients (DEVELOPER.md,
   [GoldDR](../../DEVELOPER.md#golddr-warm-standby-optional)), well before the target is enabled: SSO's DR cluster runs from a
   snapshot, so URIs added just before an outage aren't there.
7. **Write the first marker** before `DR_ENABLED` is set, or the APIs' gates find no marker and wait:
   `gh workflow run dr-promote.yml -f target=<target> -f action=init`. It writes Gold active at generation 1, and
   refuses when a marker exists.
8. **Enable DR on Gold:** `gh variable set DR_ENABLED --env <target> --body true`, then deploy Gold (merge for TEST, a
   release for PROD). The deploy renders the tunnels and the claim. The setup scripts copied `DR_ENABLED` to
   `<target>-dr` too: re-run step 5 after any change to `<target>`'s deploy variables.
9. **The peer variables:** `oc describe transportserverclaim <release>-pg-tunnel-xc -n <plate>-<target>` on Gold shows
   the F5 addresses and the port Porter gave the claim on each cluster. Set GoldDR's (Gold's address) and Gold's (GoldDR's):

   ```bash
   gh variable set DR_PEER_ADDRESS --env <target>-dr --body <Gold's F5 address>
   gh variable set DR_PEER_PORT --env <target>-dr --body <port>
   gh variable set DR_PEER_ADDRESS --env <target> --body <GoldDR's F5 address>
   gh variable set DR_PEER_PORT --env <target> --body <port>
   ```

   Re-run step 5's two `setup-environments.sh` runs, which copy them into `<target>-failover`. If the tunnel can't reach
   the peer, ask Platform Services for a firewall change (the platform's TCP connectivity doc).

10. **Check the F5 path refuses strangers** ([below](#checking-the-standby)), then deploy again: the next merge or
    release deploys GoldDR as the standby. Dispatch DR Checks (`check: lag`) and expect `streaming`.

### TLS certificates

One CA per target (TEST's can't sign anything PROD accepts). Its private key is kept offline, encrypted, under the
same custody as the shared-ui backup signing keys ([asset register](../asset-register.md)): never in Vault, a Secret or
GitHub. The leaf keys go to Vault and from there to Secrets on both clusters, like the pgBackRest Secret. All are
ECDSA P-256 signed with SHA-384; the CA lasts 5 years and each leaf 1 year.

| Secret (both clusters)               | Keys                                                             | Certificate                                                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `<release>-postgres-tls`             | `ca.crt`, `tls.crt`, `tls.key`                                   | Postgres server: SANs `<release>-postgres-primary` and `-replicas`, short and `.<namespace>[.svc[.cluster.local]]`                              |
| `<release>-postgres-replication-tls` | `ca.crt`, `tls.crt`, `tls.key`                                   | Replication client, CN `_crunchyrepl`                                                                                                           |
| `<release>-pg-tunnel-tls`            | `ca.crt`, `server.crt`, `server.key`, `client.crt`, `client.key` | Tunnel server (SAN `<release>-pg-tunnel`, which the client checks) and client (CN `<release>-pg-tunnel-client`, the only one the server admits) |

The deploy stops before Helm when `POSTGRES_CUSTOM_TLS=true` and either Postgres Secret is missing, or `DR_ENABLED=true`
and the tunnel's is (`scripts/deploy-preflight.sh`).

1. **Make the CA** (yearly leaf renewals start at step 2), on a trusted workstation:

   ```bash
   umask 077 && mkdir -p ~/sdg-pg-ca/<target> && cd ~/sdg-pg-ca/<target>
   openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ca.key
   openssl req -x509 -new -key ca.key -sha384 -days 1826 -subj '/CN=sdg-<target>-postgres-ca' \
     -addext 'basicConstraints=critical,CA:true,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign' -out ca.crt
   ```

2. **Make the leaves** (`ns=<plate>-<target>`, `r=sdg-<target>`):

   ```bash
   leaf() { # leaf <file> <CN> [subjectAltName]
     openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1.key"
     openssl req -new -key "$1.key" -subj "/CN=$2" | openssl x509 -req -CA ca.crt -CAkey ca.key -sha384 -days 365 \
       -set_serial "0x$(openssl rand -hex 16)" -out "$1.crt" -extfile <(printf '%s\n' 'basicConstraints=critical,CA:false' \
         'keyUsage=critical,digitalSignature' 'extendedKeyUsage=serverAuth,clientAuth' ${3:+"subjectAltName=$3"})
   }
   san="$(for s in primary replicas; do for d in '' ".$ns" ".$ns.svc" ".$ns.svc.cluster.local"; do
     printf 'DNS:%s-postgres-%s%s,' "$r" "$s" "$d"; done; done)"
   leaf server "$r-postgres-primary.$ns.svc" "${san%,}"
   leaf replication _crunchyrepl
   leaf tunnel-server "$r-pg-tunnel" "DNS:$r-pg-tunnel"
   leaf tunnel-client "$r-pg-tunnel-client"
   ```

3. **Store them in Vault** (logged in as in [First-time setup](#first-time-setup), step 2; `<prefix>` is `test/` for
   TEST and empty for PROD). For the first switch, and for a CA rotation, Postgres's `ca.crt` is a bundle of the new CA
   and the one clients trust now (PGO's root, from `<release>-postgres-cluster-cert`), so nothing stops verifying while
   pods restart:

   ```bash
   { cat ca.crt; oc get secret $r-postgres-cluster-cert -n $ns -o jsonpath='{.data.ca\.crt}' | base64 -d; } > bundle.crt
   vault kv put -namespace="<vault namespace>" -mount="<role>" "<prefix>postgres-tls" CA_CRT=@bundle.crt \
     TLS_CRT=@server.crt TLS_KEY=@server.key REPL_CRT=@replication.crt REPL_KEY=@replication.key
   vault kv put -namespace="<vault namespace>" -mount="<role>" "<prefix>pg-tunnel-tls" CA_CRT=@ca.crt \
     SERVER_CRT=@tunnel-server.crt SERVER_KEY=@tunnel-server.key CLIENT_CRT=@tunnel-client.crt CLIENT_KEY=@tunnel-client.key
   rm -f ./*.key ./*.csr bundle.crt   # ca.key stays in its offline custody, not here
   ```

4. **Create the Secrets** on each cluster from Vault (`oc login` to Gold, then to GoldDR; safe to re-run):

   ```bash
   v() { vault kv get -namespace="<vault namespace>" -mount="<role>" -field="$2" "<prefix>$1"; }
   secret() { oc create secret generic "$1" -n $ns "${@:2}" --dry-run=client -o yaml | oc apply -f -; }
   secret $r-postgres-tls --from-file=ca.crt=<(v postgres-tls CA_CRT) --from-file=tls.crt=<(v postgres-tls TLS_CRT) \
     --from-file=tls.key=<(v postgres-tls TLS_KEY)
   secret $r-postgres-replication-tls --from-file=ca.crt=<(v postgres-tls CA_CRT) \
     --from-file=tls.crt=<(v postgres-tls REPL_CRT) --from-file=tls.key=<(v postgres-tls REPL_KEY)
   secret $r-pg-tunnel-tls --from-file=ca.crt=<(v pg-tunnel-tls CA_CRT) \
     --from-file=server.crt=<(v pg-tunnel-tls SERVER_CRT) --from-file=server.key=<(v pg-tunnel-tls SERVER_KEY) \
     --from-file=client.crt=<(v pg-tunnel-tls CLIENT_CRT) --from-file=client.key=<(v pg-tunnel-tls CLIENT_KEY)
   ```

5. **Switch Gold to them** (first time only), in a quiet window: `gh variable set POSTGRES_CUSTOM_TLS --env <target>
   --body true` and deploy. PGO restarts the instances one at a time with the new certificates. A restarted replica's
   new replication certificate is accepted only after the switchover, so wait until `oc exec <primary> -c database --
   patronictl list` shows every member `streaming` again. The APIs follow the new Secret in the same deploy.
6. **Drop the old root** once every member streams: `vault kv patch ... "<prefix>postgres-tls" CA_CRT=@ca.crt` (only the
   target's CA) and repeat step 4. PGO picks up the new `ca.crt` without a restart.

**Renewing** (yearly, with the [other secrets](./secrets-rotation.md#schedule)): steps 2–4 with the same CA, then
`oc rollout restart deployment/<release>-pg-tunnel`; PGO reloads its certificates on change. **Rotating the CA** (every
5 years, or at once if its key may be exposed): a new CA, then steps 2–6 with `bundle.crt` holding the new and the old
CA, on both clusters.

### Checking the standby

- **Lag:** `gh workflow run dr-checks.yml -f check=lag` and read its summary: the standby's bytes behind and
  `streaming`. The scheduled run alerts when it is more than 32MiB behind twice in a row, not streaming for 30 minutes,
  or a site's dr-agent report is older than 3 minutes.
- **Each site's view:** `oc get configmap <release>-dr-status -n <plate>-<target> -o yaml` (on each cluster): the last
  marker the agent verified and when, `highest-sequence`, the fence state, and Patroni's report.
- **The F5 path refuses strangers.** Repeat after each OpenShift or PGO upgrade on either cluster, and after any change
  to the tunnel. From a host on the government network outside both clusters, against the claim's F5 address and port:

  ```bash
  openssl s_client -connect <F5 address>:<port> -brief </dev/null                     # no client certificate
  openssl s_client -connect <F5 address>:<port> -brief -cert <other target's client.crt> \
    -key <other target's client.key> </dev/null                                         # another target's CA
  ```

  Each must end in a handshake failure (HAProxy's `certificate required` or `unknown ca` alert), and Gold's primary must
  show no new connection from the tunnel pod (`select count(*) from pg_stat_activity where backend_type =
  'walsender'` unchanged). Record the check in the [run-through log](#restore-run-through-log).

### Repo2 generations

Each promotion (D, and E's promotion of Gold) starts a new repo2 path before the database becomes writable, so the
promoted site's new timeline never mixes with the old primary's WAL. Generation 1 is `/<release>-postgres` (or
`PGBACKREST_S3_PATH`); generation N is that path with `-g<N>`. The marker records the current generation, deploys write
it into the PostgresCluster, and `scripts/restore-check.sh` reads it.

- The generation before a promotion is **frozen**: nothing writes to it again, except Gold's tail at failback (E), which
  is Gold's own last WAL. Anything only the old primary committed stays recoverable from it (procedure
  [A](#a-verify-a-backup-in-a-scratch-cluster-the-run-through), with the timeline pinned).
- **Expiring a frozen generation:** only after a successful failback and once its newest backup is past retention (35
  days), delete its objects with the S3 keys from Vault, then record it in the run-through log:

  ```bash
  v() { vault kv get -namespace="<vault namespace>" -mount="<role>" -field="$1" "<vault path>"; }
  AWS_ACCESS_KEY_ID="$(v S3_KEY)" AWS_SECRET_ACCESS_KEY="$(v S3_KEY_SECRET)" \
    aws s3 rm --recursive "s3://<bucket>/<release>-postgres-g<N>/" --endpoint-url "https://<endpoint>"
  ```

  Never delete the marker's current generation or the one before it while a failback hasn't run.

## Restoring

Find the primary pod with `oc get pods -n <plate>-<env> -l postgres-operator.crunchydata.com/role=master`. Times are in
UTC, in the form `2026-12-10 18:00:00+00`. Put the edge in maintenance (`MAINTENANCE_MODE=true` on the environment and
redeploy) before restoring in place, so no one writes to a database that is about to be replaced.

### A. Verify a backup in a scratch cluster (the run-through)

Restores repo2 from S3 alone, as after losing the whole namespace, into a throwaway cluster in `<plate>-dev` (TEST's PVC
quota is full). Nothing touches the source's data.

`scripts/restore-check.sh --apply` runs steps 1–4 and writes an evidence log. It previews (read-only) without
`--apply`. It restores to a named restore point that it creates on the source after the latest backup, which only
writes WAL, so the check also proves WAL replay. It compares every `core` table's row count and an md5 of its rows
with the source's at that point, prints PASS or FAIL, the measured RTO and a log row, and always deletes the scratch
cluster and the copied Secret. The steps below are the same thing by hand. The tables live in the `portal` database
(`psql -d portal`).

1. Copy repo2's keys into the dev namespace under a scratch name (it holds TEST's repo2 passphrase, so delete it as
   soon as the check is done). Leave out the `repo1-*` lines: with no repo1 in the data source, pgBackRest refuses
   `--repo=2` (`key '2' is not valid for 'repo' option`). Don't name it `restore-check-pgbackrest`: PGO owns that name
   for the cluster's TLS Secret.
   `oc get secret sdg-test-postgres-pgbackrest -n <plate>-test -o jsonpath='{.data.s3\.conf}' | base64 -d | grep -v '^repo1-' | oc create secret generic restore-check-s3 -n <plate>-dev --from-file=s3.conf=/dev/stdin`
2. Start a timer and create the cluster (same Postgres and PostGIS versions as `charts/postgres/values.yaml`):

   ```yaml
   apiVersion: postgres-operator.crunchydata.com/v1beta1
   kind: PostgresCluster
   metadata:
     name: restore-check
   spec:
     postgresVersion: 17
     postGISVersion: '3.5'
     dataSource:
       pgbackrest:
         stanza: db
         configuration:
           - secret:
               name: restore-check-s3
         global:
           repo2-path: /sdg-test-postgres
           repo2-s3-uri-style: path
           repo2-cipher-type: aes-256-cbc
         repo:
           name: repo2
           s3: { endpoint: <endpoint>, bucket: <bucket>, region: us-east-1 }
         # Point in time; omit both options for the latest
         options: ['--type=time', '--target="<time>"']
     instances:
       - name: db
         replicas: 1
         dataVolumeClaimSpec:
           accessModes: [ReadWriteOnce]
           resources: { requests: { storage: 384Mi } }
     backups:
       pgbackrest:
         repos:
           - name: repo1
             volume:
               volumeClaimSpec:
                 accessModes: [ReadWriteOnce]
                 resources: { requests: { storage: 256Mi } }
   ```

3. Wait for it (`oc get postgrescluster restore-check -n <plate>-dev -w`), then compare with the source: row counts of
   `core.principals`, `core.identities` and `core.service_clients`, and the newest `updated_at`, which should be no
   older than the target time minus 5 minutes. Stop the timer: that is the measured RTO.
4. Clean up: `oc delete postgrescluster restore-check -n <plate>-dev` and `oc delete secret restore-check-s3 -n <plate>-dev`.
5. Add a row to the [run-through log](#restore-run-through-log).

**From a frozen generation** (to recover what only an old primary held, [Repo2 generations](#repo2-generations)): set
`repo2-path` in step 2 to that generation's path and add `--target-timeline=current` to the options, so recovery stays
on the old primary's timeline instead of following a newer one. Without a time target (`options:
['--target-timeline=current']`) it replays to the end of that WAL, Gold's tail included. With GoldDR set up, the
run-through's own script reads the current generation and the active site from the marker; log in to the active site.

### B. Point-in-time restore in place

For bad data (a broken migration, a mistaken delete) while the cluster still runs. Replaces the live database with its
state at `<time>`.

1. Maintenance on (above). Note `<time>`: just before the damage.
2. Ask PGO to restore from repo1 (repo2 if repo1 doesn't reach back far enough):

   ```bash
   oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge -p '{"spec":{"backups":{"pgbackrest":{"restore":{"enabled":true,"repoName":"repo1","options":["--type=time","--target=\"<time>\""]}}}}}'
   oc annotate postgrescluster <release>-postgres -n <plate>-<env> --overwrite \
     postgres-operator.crunchydata.com/pgbackrest-restore="$(date +%s)"
   ```

3. PGO stops the instances, restores and starts them on a new timeline. Watch `oc get pods -w` and the restore Job's
   log. Check the data, then switch the restore off so a later annotation can't repeat it:
   `oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge -p '{"spec":{"backups":{"pgbackrest":{"restore":{"enabled":false}}}}}'`
4. Take a full backup ([First-time setup](#first-time-setup), step 7): the new timeline starts here. Maintenance off.

### C. Rebuild after losing the namespace or its volumes

Rehearsed on a PR environment ([log](#restore-run-through-log)); not covered there: recreating the namespace's
OpenShift setup and Vault access (the dev namespace kept them), and maintenance mode (PRs have none).

1. Recreate the namespace's setup (`scripts/setup-openshift.sh`, Vault access) and the Secret
   ([First-time setup](#first-time-setup), step 3) **before the deploy**. If the deploy runs first, PGO creates
   `<release>-postgres-pgbackrest` itself (the name it uses for its TLS Secret) with only its certificates: the deploy
   passes, but every pgBackRest command fails with `requires option: repo1-cipher-pass`. Step 3 then adds `s3.conf`
   to PGO's Secret, which also works.
2. Run the environment's deploy (merge to `main` for TEST, `release.yml` for PROD) with maintenance on. PGO creates an
   empty cluster. pgBackRest keeps the lost cluster's backups and WAL in repo2 as the stanza's prior history and
   archives the new cluster's WAL beside it, so nothing fails. In `pgbackrest info --stanza=db` (repo host), note the
   label of repo2's newest backup of the lost cluster (`<label>`, for example `20261211-223834F`: under `db (prior)`,
   before the new cluster's first backup). Take no manual backup until step 3 is done.
3. Wait for PGO's first backup Job (to repo1) to finish (`oc get jobs`), then restore in place (B) with
   `"repoName":"repo2","options":["--set=<label>"]` instead of `--type=time`: pgBackRest replays the lost cluster's WAL
   to its end. Never restore repo2's "latest" here: once the new, empty cluster has a backup in repo2, latest restores
   nothing.
4. **Reset the app users' passwords.** The restore brings back the lost cluster's `core`, `portal` and `console` roles
   with their old passwords, but the `<release>-postgres-pguser-*` Secrets were made with new ones, so every API's
   migrate init container fails with `password authentication failed`. Clear each password and PGO generates a new
   one, sets it on the restored role and refills the Secret; then restart the APIs:

   ```bash
   for u in core portal console; do
     oc patch secret <release>-postgres-pguser-$u -n <plate>-<env> --type merge -p '{"data":{"password":"","verifier":""}}'
   done
   # wait until PGO has refilled them: each verifier non-empty
   oc rollout restart deployment/<release>-core-api deployment/<release>-portal-api deployment/<release>-console-api -n <plate>-<env>
   ```

   Not needed after B, which keeps the same Secrets.

5. Check the data (the console shows it), switch the restore off, take full backups of both repos (First-time setup,
   step 7), then maintenance off. PGO records the restored cluster as each repo's current history; `pgbackrest info`
   shows `status: ok`.

### D. Promote GoldDR when Gold is lost

DR Promote (`.github/workflows/dr-promote.yml`, `scripts/dr-promote.sh`). Every step is recorded in the marker before
it acts, so `resume` carries on where a run stopped and repeats nothing.

#### When to promote

The incident lead decides, with the product owner; for PROD, one of `prod`'s reviewers approves the run (the
`prod-failover` environment has the same team). Promote when:

- the outage probe has alerted (`GoldDR: Gold outage`: every probe of Gold's portal, its API and its OpenShift API failed
  for at least 15 minutes; the maintenance placeholder counts as up), **and**
- Platform Services confirm a Gold-wide outage, or can't say when Gold will be back, and the outage is expected to last
  longer than the [RTO](#rpo-and-rto).

Don't promote for an SDG fault on a healthy Gold: fix it there ([incident response](./incident-response.md)). Before
promoting PROD, check that BC Gov SSO answers (SSO fails over to Calgary on its own, typically within 15 minutes) and
that the preflight passes; residents can't sign in while BCSC is down, whatever SDG does.

#### Running it

1. Open the incident (severity 1) and note the time.
2. Start it: `gh workflow run dr-promote.yml -f target=prod -f action=start`. Add `-f override_reason='<why>'` only to
   pass a failed check on purpose (Gold still serving from one vantage point, OCIO unreadable); the reason goes in the
   job summary only.
3. Read the **Preflight** job's summary: every failed check is listed (the marker, Gold's portal from GitHub's runners
   and from inside GoldDR, GoldDR's standby state, Gold's last deployed images). Then approve the promote job.
   It repeats the preflight with full access (Vault, the registry and Keycloak's redirect URIs from inside GoldDR, OCIO,
   the latest migration) before changing anything.
4. The run then:
   - **Gold answers:** puts Gold in maintenance with its APIs at zero, switches its WAL and waits for GoldDR to replay
     past it before shutting Gold down: **RPO 0**. If the switch or the replay is slow (1 and 5 minutes), it keeps the
     fence and continues as below.
   - **Gold doesn't answer:** waits until GoldDR has replayed the newest WAL in the current generation, and records the
     loss window (GoldDR's last replayed commit time).
   - Then flips the marker (GoldDR active, generation N+1), suspends GoldDR's dr-agent, moves its repo2 path to N+1,
     promotes it (**the point of no return**), takes a full backup, tests each app's login (resetting only one that
     fails, as procedure C does), deploys GoldDR as primary at Gold's last images, smokes the GoldDR hosts and resumes
     GoldDR's agent once it reads the new marker.
5. The summary ends with GoldDR's URLs, the RPO or loss window, and a message for residents. Communications sends it to
   the product owner and partners: sites that load the shared header and footer, and gateway callers, keep pointing at
   Gold's hosts until they switch to GoldDR's (`packages/shared-ui/README.md` lists them for their CSP).

If it stops, the error says why. Fix the cause and `-f action=resume`. Before the database patch,
`-f action=abort` puts everything back: GoldDR's repo2 path, the marker naming Gold, and Gold un-fenced to its
release's values (maintenance as the release has it). After the patch it only moves forward. When Gold doesn't answer
during an abort, the summary says what to start by hand once it does.

**Rehearsals (TEST only):** `-f assume_gold_lost=true` skips every Gold action and takes the unreachable branch;
`-f assume_repo2_lost=true` treats OCIO as unreadable. Both are refused for PROD.

#### With OCIO down

If generation N can't be read from GoldDR, the preflight stops. With an override reason, the run promotes from the last
position GoldDR received by streaming. That loses whatever hadn't streamed, with no `archive_timeout` bound if streaming
had already fallen back to repo2; the summary records the position and the loss window. GoldDR then runs with **repo1
only**: repo2 is left out of its PostgresCluster (archiving to an unreachable bucket would fill the data volume), it
takes a full backup to repo1, and the marker records `repo2: detached`. The lag check reminds daily, and failback
refuses to start, until a person runs `gh workflow run dr-promote.yml -f target=<target> -f action=attach-repo2` once
OCIO answers: it redeploys GoldDR with repo2 at generation N+1 and takes a full backup there.

#### While GoldDR is active

- Releases deploy GoldDR first, then try Gold's standby leg, which stops at its guard and notifies until failback: that
  alert is expected. `release.yml` asks for the `prod` approval before the GoldDR leg.
- Roll back only to releases cut after the site-aware deploys (SDG-801, U7): an older tag's workflows don't read the
  marker.
- GoldDR has one database instance and no Patroni standby ([reduced protection](#golddr-warm-standby)).
- Gold's dr-agent keeps it fenced. Don't start Gold's database or APIs by hand: failback does it behind the fence.

### E. Fail back to Gold

DR Failback (`.github/workflows/dr-failback.yml`, `scripts/dr-failback.sh`). Plan it in business hours with the product
owner: the switchover itself takes residents offline for a few minutes (maintenance on both sites), and loses nothing.

1. **Wait for the ready report:** while GoldDR is active, the hourly check posts `GoldDR: Gold ready to fail back` once
   Gold has been healthy in each of the last 24 probes. The preflight needs that report from Gold's current healthy
   streak; an override reason passes without it. repo2 must be attached ([With OCIO down](#with-ocio-down)).
2. **Start:** `gh workflow run dr-failback.yml -f target=<target> -f action=start`. Read the Preflight summary and approve
   the **tail** job. It starts Gold's former primary behind its fence (APIs at zero, maintenance on), archives its last
   WAL to generation N, reports **the gap** (how many bytes Gold's WAL runs past the point GoldDR forked from it) and
   shuts it down again. Nothing is deleted.
3. **Read the gap, then approve the rebuild job.** A few hundred bytes are Gold's own shutdown and startup records.
   More means Gold committed something GoldDR never received (Gold kept running unseen, ADR 0002's residual): it is kept
   in generation N, and can be recovered after the failback with procedure A from that frozen generation, then
   re-entered by hand. The rebuild job:
   - deletes Gold's former cluster (generation N stays in OCIO) and waits for its volumes to go;
   - deploys Gold as GoldDR's standby and waits until it streams and has caught up;
   - **switches over:** GoldDR's APIs to zero and maintenance on, a WAL switch to capture GoldDR's last position, GoldDR
     shut down, and a check that Gold received past it. If Gold didn't, it starts GoldDR again, which keeps serving with
     Gold as its standby, and stops;
   - flips the marker (Gold active, GoldDR's generation + 1), moves Gold's repo2 path, promotes Gold (**the point of
     no return**), takes a full backup, tests the logins, deploys Gold as primary (maintenance as `MAINTENANCE_MODE`
     says), smokes it and resumes Gold's dr-agent;
   - deletes GoldDR's cluster and deploys it as Gold's standby.
4. Tell partners to switch back to Gold's hosts. Watch the next lag check report GoldDR `streaming`.

`-f action=resume` carries on; a run past the tail asks for one approval only. `-f action=abort` works until Gold's
promotion and puts GoldDR back as the primary: during the tail it shuts Gold down again; while Gold's standby is being
built, or before GoldDR shuts down, it deletes Gold's standby; after GoldDR shut down, or after the marker flip, it
starts GoldDR again and leaves Gold as its standby. GoldDR's dr-agent is suspended first and resumed once it reads the
marker.

**If Gold's tail can't be archived** (its database won't start, or generation N won't take its WAL), the tail job stops
before deleting anything. Resume with `-f override_reason='<why>'` to go on anyway: the rebuild then **keeps** every
Gold data PVC, without its owner and PGO's labels and labelled `sdg.gov.bc.ca/dr-kept-generation=<N>`, and the summary
names them. To read one, mount it read-only in a scratch pod in the same namespace (`oc debug` or a Pod with the PVC as
a volume) and copy the data directory out; or start a scratch PostgresCluster on it in `<plate>-dev` after copying. Delete
the kept PVCs once their data is recovered or judged not needed, and record it in the incident:
`oc delete pvc -l sdg.gov.bc.ca/dr-kept-generation=<N> -n <plate>-<target>`. They count against the namespace's PVC
quota until then.

## Rotation

- **S3 keys:** get new keys from Object Storage, `vault kv patch` them (as in step 2), update the Secret (step 3),
  then restart the repo host and instances (`oc rollout restart statefulset -n <plate>-<env> -l postgres-operator.crunchydata.com/cluster=<release>-postgres`).
  Revoke the old keys once `pgbackrest info` succeeds.
- **A cipher passphrase** (yearly, or at once if exposed): a repo can't change passphrase, so start a new one. Write the
  new passphrase to Vault as a new key (for example `REPO2_CIPHER_PASS_2027`), recreate the Secret with it, and change
  the repo's path (`postgres.backups.s3.path` through `PGBACKREST_S3_PATH`, or repo1's
  `postgres.backups.path` in `charts/sdg/values-<env>.yaml` through a PR), deploy and take a full backup. Keep the old passphrase in Vault until the old path's
  backups are past retention, then delete the old path's objects and the old key. With GoldDR set up, update GoldDR's
  copy of the Secret too, and keep `PGBACKREST_S3_PATH` as the base: the generation suffix goes after it.
- **Postgres and tunnel certificates:** [TLS certificates](#tls-certificates). **The marker's keys and the DR tokens:**
  the [secrets runbook](./secrets-rotation.md#golddr-keys-and-tokens).

## Restore run-through log

| Date       | Environment                  | Procedure                                                                                          | Restore target                                                                                                                         | Measured RTO                                                                     | By             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ---------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-11 | TEST                         | A (scratch cluster in `d62e77-dev`, repo2 from S3 only)                                            | Restore point `restore-check-20261211T001840Z`, after full backup `20261210-235402F` (WAL replayed through `000000050000001000000099`) | 1 min 33 s                                                                       | Sid McLaughlin | PASS: all 7 `core` tables match the source (row count and md5 of rows). A first attempt at 00:00 UTC failed: the copied `s3.conf` included `repo1-cipher-pass`, so pgBackRest refused `--repo=2`; fixed in `scripts/restore-check.sh` and step 1 above. Evidence logs attached to SDG-758.                                                                                                                                                                                                                  |
| 2026-12-11 | PROD                         | A (scratch cluster in `d62e77-dev`, repo2 from S3 only)                                            | Restore point `restore-check-20261211T214411Z`, after full backup `20261211-213641F`                                                   | 1 min 12 s                                                                       | Sid McLaughlin | PASS: all 7 `core` tables match the source (row count and md5 of rows). PROD was pre-launch behind maintenance, so every table was empty: this proves the off-cluster restore, decryption and WAL replay, not data volume. Scratch cluster and copied Secret deleted after. Evidence log attached to SDG-758.                                                                                                                                                                                               |
| 2026-12-11 | PR (`sdg-152`, `d62e77-dev`) | C (release uninstalled, PVCs and Secret deleted; Secret from Vault, pipeline deploy, B from repo2) | Backup `20261211-223834F` (repo2, `--set`), the lost cluster's WAL replayed to its end                                                 | About 15 min of steps (excludes time away from the desk while diagnosing step 4) | Sid McLaughlin | PASS after a fix: data verified 14 min after the start (all 7 `core` tables match the fingerprint taken before the loss; restore Job 31 s), but the APIs couldn't sign in to the restored database until its users' passwords were reset (C step 4, found in this run; the reset and API restart took under a minute). Also fixed in C: the Secret must precede the deploy, and the restore must pin `--set` (repo2 kept the lost cluster as prior history instead of failing). Lessons learned on SDG-784. |

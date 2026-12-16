# shellcheck shell=bash
# Sourced by setup-openshift.sh, not run on its own: the GoldDR warm standby's accounts (SDG-801, KTD7, KTD9), in each
# DR namespace (<plate>-test and <plate>-prod) on the cluster you're logged in to. Uses that script's REPO, APPLY and
# its status, report and exists functions.
#   dr-agent    the agent CronJob's account (charts/dr-agent): get and patch on the one PostgresCluster, the three API
#               Deployments and their scale, the edge Deployment and the agent's status ConfigMap; list on pods, to
#               find the leader. Its pods mount their own token.
#   dr-monitor  the lag check's account (U10): get on the status ConfigMap and the PostgresCluster, nothing else, with a
#               token Secret `dr-monitor-token`, which setup-environments.sh copies to the `-dr-monitor` environments.
# A Role whose rules differ from these is replaced, as the shared-ui re-signer's is.

# check_cluster <gold|golddr>: the login must be on that cluster, so a GoldDR token never lands in a Gold scope
check_cluster() {
  local server
  server="$(oc whoami --show-server)"
  if [ "$1" = golddr ] && [[ "$server" != *//api.golddr.* ]]; then
    echo "--cluster golddr needs an oc login on GoldDR (https://api.golddr.devops.gov.bc.ca:6443), not ${server}." >&2
    exit 1
  elif [ "$1" = gold ] && [[ "$server" == *//api.golddr.* ]]; then
    echo "Logged in to GoldDR (${server}): pass --cluster golddr, or log in to Gold." >&2
    exit 1
  fi
}

# release_of <namespace>: the release a namespace runs, as scripts/deploy-values.sh names it
release_of() { echo "$(tr '[:upper:]' '[:lower:]' <<< "${REPO#*/}")-${1##*-}"; }

dr_agent_rules() { # <release>
  jq -nc --arg r "$1" '[
    {apiGroups: ["postgres-operator.crunchydata.com"], resources: ["postgresclusters"], resourceNames: ["\($r)-postgres"],
      verbs: ["get", "patch"]},
    {apiGroups: ["apps"], resources: ["deployments"],
      resourceNames: ["\($r)-console-api", "\($r)-core-api", "\($r)-edge", "\($r)-portal-api"], verbs: ["get", "patch"]},
    {apiGroups: ["apps"], resources: ["deployments/scale"],
      resourceNames: ["\($r)-console-api", "\($r)-core-api", "\($r)-portal-api"], verbs: ["get", "patch", "update"]},
    {apiGroups: [""], resources: ["configmaps"], resourceNames: ["\($r)-dr-status"], verbs: ["get", "patch"]},
    {apiGroups: [""], resources: ["pods"], verbs: ["list"]}]'
}
dr_monitor_rules() { # <release>
  jq -nc --arg r "$1" '[
    {apiGroups: ["postgres-operator.crunchydata.com"], resources: ["postgresclusters"], resourceNames: ["\($r)-postgres"],
      verbs: ["get"]},
    {apiGroups: [""], resources: ["configmaps"], resourceNames: ["\($r)-dr-status"], verbs: ["get"]}]'
}

# Rules in a comparable form: every list sorted, absent lists empty
NORMALIZE_RULES='[.[] | {apiGroups: (.apiGroups // [] | sort), resources: (.resources // [] | sort),
  resourceNames: (.resourceNames // [] | sort), verbs: (.verbs // [] | sort)}] | sort'

# put_role <create|replace> <namespace> <name> <rules JSON>
put_role() {
  jq -n --arg n "$3" --arg ns "$2" --argjson r "$4" \
    '{apiVersion: "rbac.authorization.k8s.io/v1", kind: "Role", metadata: {name: $n, namespace: $ns}, rules: $r}' \
    | oc "$1" -f -
}

# narrow_account <namespace> <name> <rules JSON> <with token: true|false>: ServiceAccount, Role and RoleBinding <name>
narrow_account() {
  local ns="$1" name="$2" rules="$3" have
  report "$ns" "serviceaccount/${name}" "$(exists sa "$name" -n "$ns")" oc create sa "$name" -n "$ns"
  if ! have="$(oc get role "$name" -n "$ns" -o json 2>/dev/null)"; then
    report "$ns" "role/${name}" false put_role create "$ns" "$name" "$rules"
  elif [ "$(jq -c ".rules | ${NORMALIZE_RULES}" <<< "$have")" = "$(jq -c "$NORMALIZE_RULES" <<< "$rules")" ]; then
    status "${ns} role/${name}" ok
  else
    [ "$APPLY" = false ] || put_role replace "$ns" "$name" "$rules" >/dev/null
    status "${ns} role/${name}" change "replace its rules"
  fi
  report "$ns" "rolebinding/${name}" "$(exists rolebinding "$name" -n "$ns")" \
    oc create rolebinding "$name" --role="$name" --serviceaccount="${ns}:${name}" -n "$ns"
  [ "$4" = false ] || report "$ns" "secret/${name}-token" "$(exists secret "${name}-token" -n "$ns")" \
    token_secret "$ns" "$name"
}

# dr_accounts <namespace>: the agent's and the monitor's accounts
dr_accounts() {
  local release
  release="$(release_of "$1")"
  narrow_account "$1" dr-agent "$(dr_agent_rules "$release")" false
  narrow_account "$1" dr-monitor "$(dr_monitor_rules "$release")" true
}

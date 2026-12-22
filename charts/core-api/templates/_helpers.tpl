{{/* Vault KV v2 path holding OPENFGA_PRESHARED_KEY (KTD6): vault.secretPath, default <role>/openfga (the openfga chart's). */}}
{{- define "core-api.vaultSecretPath" -}}
{{- $role := .Values.vault.role | required "vault.role is required" -}}
{{- .Values.vault.secretPath | default (printf "%s/openfga" $role) -}}
{{- end -}}

{{/* Vault Agent template: one dotenv line per key. The Vault braces are emitted literally, not run by Helm. */}}
{{- define "core-api.vaultTemplate" -}}
{{ printf "{{- with secret %q }}" (include "core-api.vaultSecretPath" .) }}
{{ "OPENFGA_PRESHARED_KEY='{{ index .Data.data \"OPENFGA_PRESHARED_KEY\" }}'" }}
{{ "{{- end }}" }}
{{- end -}}

{{/*
Pre-populate-only agent, run before the pod's own init containers (agent-init-first) because authz-setup reads the
rendered file too. It authenticates with the projected token in the vault-token volume, which only the agent mounts
(agent-service-account-token-volume-name), so the pod automounts none. Shared by the Deployment and the authz-sync
CronJob, which name the containers that get the file.
Usage: include "core-api.vaultAnnotations" (dict "context" $ "containers" "authz-setup,core-api")
*/}}
{{- define "core-api.vaultAnnotations" -}}
{{- $containers := .containers -}}
{{- with .context -}}
vault.hashicorp.com/agent-inject: 'true'
vault.hashicorp.com/agent-pre-populate-only: 'true'
vault.hashicorp.com/agent-init-first: 'true'
vault.hashicorp.com/agent-inject-token: 'false'
vault.hashicorp.com/agent-inject-containers: {{ $containers }}
vault.hashicorp.com/agent-service-account-token-volume-name: vault-token
vault.hashicorp.com/agent-requests-cpu: {{ .Values.vault.agentResources.requests.cpu | quote }}
vault.hashicorp.com/agent-requests-mem: {{ .Values.vault.agentResources.requests.memory | quote }}
vault.hashicorp.com/agent-limits-cpu: {{ .Values.vault.agentResources.limits.cpu | quote }}
vault.hashicorp.com/agent-limits-mem: {{ .Values.vault.agentResources.limits.memory | quote }}
vault.hashicorp.com/role: {{ .Values.vault.role | required "vault.role is required" | quote }}
vault.hashicorp.com/auth-path: {{ .Values.vault.authPath | quote }}
vault.hashicorp.com/namespace: {{ .Values.vault.namespace | quote }}
vault.hashicorp.com/agent-inject-secret-core-api.env: {{ include "core-api.vaultSecretPath" . | quote }}
vault.hashicorp.com/agent-inject-template-core-api.env: |
  {{- include "core-api.vaultTemplate" . | nindent 2 }}
{{- end -}}
{{- end -}}

{{/*
The authz-sync CronJob's labels (KTD8): its own app.kubernetes.io/name, core-api-authz-sync, so core-api's Service,
PodDisruptionBudget and NetworkPolicy, which select common.selectorLabels, never select its pod.
*/}}
{{- define "core-api.authzSyncSelectorLabels" -}}
{{- include "common.peerSelectorLabels" (dict "name" "core-api-authz-sync" "context" .) -}}
{{- end -}}

{{- define "core-api.authzSyncLabels" -}}
helm.sh/chart: {{ include "common.chart" . }}
{{ include "core-api.authzSyncSelectorLabels" . }}
{{- with .Chart.AppVersion }}
app.kubernetes.io/version: {{ . | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: sdg
app.kubernetes.io/component: authz-sync
{{- end -}}

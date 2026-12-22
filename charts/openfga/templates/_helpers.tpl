{{- define "openfga.image" -}}
{{- printf "%s:%s@%s" .Values.image.repository .Values.image.tag .Values.image.digest -}}
{{- end -}}

{{/*
OpenFGA's datastore env (server and `openfga migrate`): the openfga login's PGO uri, which has no query string, with
sslmode=verify-full against PGO's CA (common.postgresCaMount). Kubernetes expands $(PGO_URI) from the entry above it.
*/}}
{{- define "openfga.datastoreEnv" -}}
{{- if not .Values.database.caSecretName }}
{{- fail "database.caSecretName is required: OpenFGA verifies Postgres's certificate against PGO's CA" }}
{{- end -}}
- name: PGO_URI
  valueFrom:
    secretKeyRef:
      name: {{ include "common.tplvalue" (dict "value" .Values.database.secretName "context" .) }}
      key: {{ .Values.database.secretKey }}
- name: OPENFGA_DATASTORE_URI
  value: $(PGO_URI)?sslmode=verify-full&sslrootcert=/etc/postgres-ca/ca.crt
{{- end -}}

{{- define "openfga.vaultSecretPath" -}}
{{- .Values.vault.secretPath | default (printf "%s/openfga" (.Values.vault.role | required "vault.role is required")) -}}
{{- end -}}

{{/*
Vault Agent template for /etc/openfga/config.yaml: the current key and, during a rotation, the previous one (OpenFGA
accepts any listed key). toJSON quotes each key as YAML. The Vault braces are emitted literally, not run by Helm.
*/}}
{{- define "openfga.vaultTemplate" -}}
{{ printf "{{- with secret %q }}" (include "openfga.vaultSecretPath" .) }}
authn:
  preshared:
    keys:
      - {{ "{{ index .Data.data \"OPENFGA_PRESHARED_KEY\" | toJSON }}" }}
      {{ "{{- with index .Data.data \"OPENFGA_PRESHARED_KEY_PREVIOUS\" }}" }}
      - {{ "{{ . | toJSON }}" }}
      {{ "{{- end }}" }}
{{ "{{- end }}" }}
{{- end -}}

{{/*
Pre-populate-only agent (no sidecar, no token file for the app). It authenticates with the projected token in the
vault-token volume, which only the agent mounts (agent-service-account-token-volume-name), so the pod automounts none.
The rendered file lands in the injector's memory volume, mounted at /etc/openfga in the openfga container.
*/}}
{{- define "openfga.vaultAnnotations" -}}
vault.hashicorp.com/agent-inject: 'true'
vault.hashicorp.com/agent-pre-populate-only: 'true'
vault.hashicorp.com/agent-inject-token: 'false'
vault.hashicorp.com/agent-inject-containers: openfga
vault.hashicorp.com/agent-service-account-token-volume-name: vault-token
vault.hashicorp.com/agent-requests-cpu: {{ .Values.vault.agentResources.requests.cpu | quote }}
vault.hashicorp.com/agent-requests-mem: {{ .Values.vault.agentResources.requests.memory | quote }}
vault.hashicorp.com/agent-limits-cpu: {{ .Values.vault.agentResources.limits.cpu | quote }}
vault.hashicorp.com/agent-limits-mem: {{ .Values.vault.agentResources.limits.memory | quote }}
vault.hashicorp.com/role: {{ .Values.vault.role | required "vault.role is required" | quote }}
vault.hashicorp.com/auth-path: {{ .Values.vault.authPath | quote }}
vault.hashicorp.com/namespace: {{ .Values.vault.namespace | quote }}
vault.hashicorp.com/agent-inject-secret-openfga: {{ include "openfga.vaultSecretPath" . | quote }}
vault.hashicorp.com/agent-inject-file-openfga: config.yaml
vault.hashicorp.com/secret-volume-path-openfga: /etc/openfga
vault.hashicorp.com/agent-inject-template-openfga: |
  {{- include "openfga.vaultTemplate" . | nindent 2 }}
{{- end -}}

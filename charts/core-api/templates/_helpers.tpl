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

{{- define "core-api.vaultAnnotations" -}}
vault.hashicorp.com/agent-inject: 'true'
vault.hashicorp.com/agent-pre-populate-only: 'true'
vault.hashicorp.com/agent-inject-token: 'false'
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

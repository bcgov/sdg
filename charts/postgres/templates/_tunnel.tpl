{{/* The replication tunnel's names and labels (SDG-801, KTD3); its own, so no postgres selector matches its pods. */}}
{{- define "postgres.tunnelName" -}}
{{- printf "%s-pg-tunnel" .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "postgres.tunnelSelectorLabels" -}}
app.kubernetes.io/name: pg-tunnel
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "postgres.tunnelLabels" -}}
helm.sh/chart: {{ include "common.chart" . }}
{{ include "postgres.tunnelSelectorLabels" . }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: sdg
app.kubernetes.io/component: replication-tunnel
{{- end -}}

{{/* dr.site must be gold or golddr while dr.enabled; peerAddress and peerPort come together. */}}
{{- define "postgres.drCheck" -}}
{{- if .Values.dr.enabled -}}
{{- if not (has .Values.dr.site (list "gold" "golddr")) -}}
{{- fail "postgres.dr.site must be gold or golddr while dr.enabled" -}}
{{- end -}}
{{- if and .Values.dr.peerAddress (not .Values.dr.peerPort) -}}
{{- fail "postgres.dr.peerPort is required with dr.peerAddress" -}}
{{- end -}}
{{- if and .Values.dr.peerPort (not .Values.dr.peerAddress) -}}
{{- fail "postgres.dr.peerAddress is required with dr.peerPort" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
The GoldDR active-site gate (SDG-801, KTD7): an initContainer on core-api, portal-api and console-api that exits 0 only
while the signed marker names this site (packages/database/dr-agent/dr-gate.sh). Renders nothing unless
global.dr.enabled. Reads global.dr: site (gold|golddr), target (test|prod), markerUrl, publicKeys (PEM), image
(registry/tag fall back to global.image). The pod needs the tmp emptyDir (every API has one) and common.drStatusVolume.
*/}}
{{- define "common.drGate" -}}
{{- $dr := (.Values.global | default dict).dr | default dict -}}
{{- if $dr.enabled -}}
- name: dr-gate
  image: {{ include "common.image" (dict "image" (merge (dict "name" "dr-agent") ($dr.image | default dict)) "context" .) }}
  command: [dr-gate]
  env:
    - name: DR_SITE
      value: {{ $dr.site | required "global.dr.site is required with global.dr.enabled" | quote }}
    - name: DR_TARGET
      value: {{ $dr.target | required "global.dr.target is required with global.dr.enabled" | quote }}
    - name: DR_MARKER_URL
      value: {{ $dr.markerUrl | required "global.dr.markerUrl is required with global.dr.enabled" | quote }}
    - name: DR_STATE_PUBLIC_KEYS
      value: {{ $dr.publicKeys | required "global.dr.publicKeys is required with global.dr.enabled" | quote }}
  securityContext:
    {{- include "common.containerSecurityContext" . | nindent 4 }}
  resources:
    requests:
      cpu: 5m
      memory: 16Mi
    limits:
      memory: 64Mi
  volumeMounts:
    - name: tmp
      mountPath: /tmp
    - name: dr-status
      mountPath: /dr-status
      readOnly: true
{{- end }}
{{- end -}}

{{/* The dr-agent's status ConfigMap (<release>-dr-status), optional, for the gate's cached marker; with global.dr.enabled only. */}}
{{- define "common.drStatusVolume" -}}
{{- if ((.Values.global | default dict).dr | default dict).enabled -}}
- name: dr-status
  configMap:
    name: {{ .Release.Name }}-dr-status
    optional: true
{{- end }}
{{- end -}}

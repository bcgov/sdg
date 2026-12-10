{{/*
NetworkPolicy egress rules (charts/README.md, Network policies). NetworkPolicy can't match hostnames, so the rules
select peers by label and everything outside the cluster by IP block. A platform setting comes from
networkPolicy.<key>, then global.networkPolicy.<key>, then the OpenShift default given here: values.yaml keeps it empty.
Usage: (include "common.networkPolicySetting" (dict "context" $ "key" "externalEgress" "default" $list) | fromYaml).value
*/}}
{{- define "common.networkPolicySetting" -}}
{{- $np := .context.Values.networkPolicy | default dict -}}
{{- $global := (.context.Values.global | default dict).networkPolicy | default dict -}}
{{- toYaml (dict "value" (index $np .key | default (index $global .key) | default .default)) -}}
{{- end -}}

{{/*
Cluster DNS. OpenShift's DNS pods (namespace openshift-dns) listen on 5353 behind the dns-default Service's 53, and
OVN-Kubernetes matches egress after the Service's DNAT; 53 stays for CNIs that match before it.
networkPolicy.dnsNamespaceSelector replaces the namespace selector (e.g. kube-system elsewhere).
*/}}
{{- define "common.dnsEgressRule" -}}
{{- $default := dict "matchLabels" (dict "kubernetes.io/metadata.name" "openshift-dns") -}}
{{- $selector := (include "common.networkPolicySetting" (dict "context" . "key" "dnsNamespaceSelector" "default" $default) | fromYaml).value -}}
- to:
    - namespaceSelector:
        {{- toYaml $selector | nindent 8 }}
  ports:
    - port: 53
      protocol: UDP
    - port: 53
      protocol: TCP
    - port: 5353
      protocol: UDP
    - port: 5353
      protocol: TCP
{{- end -}}

{{/* A sibling chart's pods in the same release, on TCP ports. Usage: include "common.peerEgressRule" (dict "context" $ "name" "core-api" "ports" (list 3000)) */}}
{{- define "common.peerEgressRule" -}}
- to:
    - podSelector:
        matchLabels:
          {{- include "common.peerSelectorLabels" (dict "name" .name "context" .context) | nindent 10 }}
  ports:
    {{- range .ports }}
    - port: {{ . }}
      protocol: TCP
    {{- end }}
{{- end -}}

{{/* The PGO cluster's pods (instances, or PgBouncer) on 5432: database.clusterName (tpl), default <release>-postgres. */}}
{{- define "common.postgresEgressRule" -}}
{{- $cluster := .Values.database.clusterName | default (printf "%s-postgres" .Release.Name) -}}
- to:
    - podSelector:
        matchLabels:
          postgres-operator.crunchydata.com/cluster: {{ include "common.tplvalue" (dict "value" $cluster "context" .) }}
  ports:
    - port: 5432
      protocol: TCP
{{- end -}}

{{/* A list of { cidr, except, ports } (ports default [443]) as TCP ipBlock rules. Usage: include "common.ipBlockEgressRules" (dict "rules" $list) */}}
{{- define "common.ipBlockEgressRules" -}}
{{- range .rules }}
- to:
    - ipBlock:
        cidr: {{ .cidr | required "networkPolicy egress entries need a cidr" }}
        {{- with .except }}
        except:
          {{- toYaml . | nindent 10 }}
        {{- end }}
  ports:
    {{- range (.ports | default (list 443)) }}
    - port: {{ . }}
      protocol: TCP
    {{- end }}
{{- end }}
{{- end -}}

{{/*
HTTPS out of the cluster (Keycloak, Vault): networkPolicy.externalEgress, default TCP 443 to any address outside the
private, CGNAT (OVN's join subnet) and link-local (cloud metadata) ranges, so no in-cluster pod or Service matches it.
*/}}
{{- define "common.externalEgressRule" -}}
{{- $default := list (dict "cidr" "0.0.0.0/0" "except" (list "10.0.0.0/8" "100.64.0.0/10" "169.254.0.0/16" "172.16.0.0/12" "192.168.0.0/16") "ports" (list 443)) -}}
{{- $rules := (include "common.networkPolicySetting" (dict "context" . "key" "externalEgress" "default" $default) | fromYaml).value -}}
{{- include "common.ipBlockEgressRules" (dict "rules" $rules) | trim -}}
{{- end -}}

{{/*
The Kubernetes API (Patroni's leader election, Alloy's pod discovery): networkPolicy.kubeApiEgress. The default is the
control plane's 6443, which OVN-Kubernetes matches after the kubernetes Service's DNAT, and 443 to that Service's
OpenShift address (172.30.0.1) for CNIs that match before it. Narrow the 6443 CIDR to the control-plane nodes if known.
*/}}
{{- define "common.kubeApiEgressRule" -}}
{{- $default := list (dict "cidr" "0.0.0.0/0" "ports" (list 6443)) (dict "cidr" "172.30.0.1/32" "ports" (list 443)) -}}
{{- $rules := (include "common.networkPolicySetting" (dict "context" . "key" "kubeApiEgress" "default" $default) | fromYaml).value -}}
{{- include "common.ipBlockEgressRules" (dict "rules" $rules) | trim -}}
{{- end -}}

{{/*
The observability stack's Alloy at global.observability.collectorHost, only when it is set. The host is a Service
name, <service>[.<namespace>[.svc…]]: its namespace part selects Alloy's namespace; without one, Alloy is in this
release's namespace. Usage: include "common.collectorEgressRule" (dict "context" $ "port" 4318)
*/}}
{{- define "common.collectorEgressRule" -}}
{{- $o := include "common.observability" .context | fromYaml -}}
{{- with $o.collectorHost -}}
{{- $parts := splitList "." . -}}
{{- if and (gt (len $parts) 2) (ne (index $parts 2) "svc") -}}
{{- fail (printf "global.observability.collectorHost must be a Service host (<service>.<namespace>.svc), got %q" .) -}}
{{- end -}}
- to:
    {{- if gt (len $parts) 1 }}
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: {{ index $parts 1 }}
      podSelector:
    {{- else }}
    - podSelector:
    {{- end }}
        matchLabels:
          app.kubernetes.io/name: alloy
  ports:
    - port: {{ $.port }}
      protocol: TCP
{{- end -}}
{{- end -}}

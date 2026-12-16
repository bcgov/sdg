# The GoldDR gate and agent (SDG-801, KTD7): the dr-gate initContainer on the APIs and the dr-agent CronJob, with
# scripts/dr-state.sh to verify the marker. Builds from the repo root like the other images:
#   podman build -f packages/database/dr-agent/Dockerfile .
FROM docker.io/library/alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
# The base image's packages are upgraded first (the pinned digest lags Alpine's security fixes), then apk is removed.
RUN apk upgrade --no-cache && apk add --no-cache bash curl jq openssl kubectl && apk --purge del apk-tools
COPY scripts/dr-state.sh /usr/local/bin/dr-state
COPY packages/database/dr-agent/dr-gate.sh /usr/local/bin/dr-gate
COPY packages/database/dr-agent/dr-agent.sh /usr/local/bin/dr-agent
# Non-root like the other images; OpenShift replaces the UID with an arbitrary one in group 0.
USER 1001
CMD ["dr-agent"]

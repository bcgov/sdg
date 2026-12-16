# The cross-cluster replication tunnel (SDG-801, KTD3): HAProxy with haproxy.cfg, run as charts/postgres's
# <release>-pg-tunnel Deployment when DR is enabled. Builds from the repo root like the other images:
#   podman build -f packages/database/pg-tunnel/Dockerfile .
# The base is the HAProxy LTS Alpine image pinned by index digest. Its binary carries no file capability (OpenShift drops
# every capability, and exec of a binary that requests one fails); the build fails if a new base adds one.
FROM docker.io/library/haproxy:3.4.9-alpine@sha256:8f7c50f006092838b784e8a959072202bcff7b79291074134d46d12859b5e66b
USER root
# The base image's packages are upgraded first (the pinned digest lags Alpine's security fixes), then apk is removed.
RUN apk upgrade --no-cache \
  && apk add --no-cache --virtual .caps libcap-utils \
  && ! getcap /usr/local/sbin/haproxy | grep -q . \
  && apk del --no-cache .caps \
  && apk --purge del apk-tools
COPY packages/database/pg-tunnel/haproxy.cfg /usr/local/etc/haproxy/haproxy.cfg
# Non-root like the other images; OpenShift replaces the UID with an arbitrary one in group 0.
USER 1001
EXPOSE 5432 8404 15432
CMD ["haproxy", "-f", "/usr/local/etc/haproxy/haproxy.cfg"]

#!/bin/sh
set -eu

: "${BACKEND_METRICS_TARGET:?BACKEND_METRICS_TARGET is required}"

sed "s|__BACKEND_METRICS_TARGET__|${BACKEND_METRICS_TARGET}|g" \
  /etc/prometheus/prometheus.yml.template \
  > /etc/prometheus/prometheus.yml

exec /bin/prometheus \
  --config.file=/etc/prometheus/prometheus.yml \
  --storage.tsdb.path=/prometheus \
  --web.enable-lifecycle

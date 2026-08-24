FROM prom/prometheus:v3.2.1

USER root

COPY infra/azure/prometheus/prometheus.yml.template /etc/prometheus/prometheus.yml.template
COPY infra/azure/prometheus/entrypoint.sh /usr/local/bin/ibee-prometheus-entrypoint

RUN chmod +x /usr/local/bin/ibee-prometheus-entrypoint

ENTRYPOINT ["/usr/local/bin/ibee-prometheus-entrypoint"]

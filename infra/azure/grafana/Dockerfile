FROM grafana/grafana:11.5.0

COPY infra/grafana/grafana.ini /etc/grafana/grafana.ini
COPY infra/grafana/provisioning/dashboards /etc/grafana/provisioning/dashboards
COPY infra/grafana/dashboards /var/lib/grafana/dashboards
COPY infra/azure/grafana/provisioning/datasources /etc/grafana/provisioning/datasources

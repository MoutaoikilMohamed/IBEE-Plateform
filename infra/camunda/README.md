# I-BEE DMN Decision Engine

This optional local stack runs Camunda as the external DMN decision engine for
I-BEE. It evaluates versioned policies; it does not receive raw IoT payloads
and it does not persist measurements or update HiveTwin.

## Start

From the repository root:

```powershell
docker compose -f infra/docker-compose.yml --profile dmn up -d
docker compose -f infra/docker-compose.yml --profile dmn ps
```

The local REST API is available at `http://localhost:8088/v2`.
The Camunda monitoring UI is available at `http://localhost:8088/operate`.

For local development, the default UI account is `demo` / `demo`. The REST API
is intentionally open in the lightweight local setup. Do not expose it on a
public network.

## Intended flow

```text
MeasurementCommand + reliable context
  -> DmnDecisionGateway (FastAPI)
  -> Camunda EvaluateDecision API
  -> ACCEPTED / SUSPICIOUS / REJECTED + applied policy version
  -> PersistenceCoordinator
```

Camunda uses Elasticsearch for its local decision and history store, separate
from I-BEE PostgreSQL domain data. This configuration is for development,
demonstration and testing; an Azure production deployment requires a managed,
secured storage strategy.

## Stop

```powershell
docker compose -f infra/docker-compose.yml --profile dmn stop camunda camunda-elasticsearch
```

To remove the containers while retaining DMN data, run
`docker compose -f infra/docker-compose.yml --profile dmn down`. Do not add
`-v` unless you deliberately want to delete the `camunda_data` and
`camunda_elastic` volumes.

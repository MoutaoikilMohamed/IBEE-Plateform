# I-BEE DMN Decision Engine

This optional local stack runs Camunda as the external DMN decision engine for
I-BEE. It evaluates versioned policies; it does not receive raw IoT payloads
and it does not persist measurements or update HiveTwin.

## Policy groups

The executable DMN tables are versioned in `infra/camunda/dmn/` and mirror the
current backend policy exactly:

- `power-decision.dmn`: main and backup power;
- `position-decision.dmn`: magnetic reference and geofence;
- `lid-decision.dmn`: lid state and its opening duration;
- `operational-aggregation.dmn`: priority `CRITICAL > WARNING > DEGRADED > NORMAL`.

There are three local decisions plus their aggregation. A fourth local table,
such as `AvailabilityDecision`, must only be introduced when the operational
contract exposes an admissible heartbeat or connectivity signal.

`dmn/environmental/` is a separate policy group for the future
`environmental-sensors` telemetry profile in version `2.0.0`:

- `humidity-decision.dmn`;
- `temperature-decision.dmn`;
- `battery-voltage-decision.dmn`;
- `sound-decision.dmn`;
- `connectivity-decision.dmn`;
- `environmental-aggregation.dmn`.

These tables are deliberately not called by the current five-signal TOR
pipeline. I-BEE must first assign the `environmental-sensors` version `2.0.0`
profile to a hive and provide the corresponding canonical telemetry. The
profile is owned by I-BEE's device configuration; Camunda only evaluates the
selected model. The explicit mapping is versioned in
`dmn/profile-catalog.json`:

- `operational-tor` `1.0.0` -> Power, Position, Lid, OperationalAggregation;
- `environmental-sensors` `2.0.0` -> Temperature, Humidity, BatteryVoltage,
  Sound, Connectivity, EnvironmentalAggregation.

The thresholds are the explicit baseline of `environmental-sensors` `2.0.0`: humidity
normal from 35 to 80 percent, temperature normal from 10 to 45 C, battery
normal from 3.5 V, sound normal up to 75 dB, and a heartbeat fresh within
120 seconds. A new validated profile must be deployed as a new DMN version,
not edited silently in production.

Deploy a policy group after the engine is ready. Deploying a group again creates
a new Camunda version only for the models in that group:

```powershell
.\infra\camunda\Deploy-OperationalDmn.ps1
.\infra\camunda\Deploy-OperationalDmn.ps1 -PolicyGroup environmental
```

Use `-PolicyGroup all` only when a deliberate coordinated release of both
groups is required.

Camunda's displayed `version` is a technical deployment counter. It is not the
I-BEE telemetry profile version: a redeployment can increase Camunda's counter
without changing the hardware contract. Use `profile-catalog.json` and the
`OperationalProfile.name` / `OperationalProfile.version` persisted by I-BEE to
identify the business profile used for a decision.

The script uses Camunda's atomic `POST /v2/deployments` API: either all four
tables are accepted together, or none of them is changed.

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

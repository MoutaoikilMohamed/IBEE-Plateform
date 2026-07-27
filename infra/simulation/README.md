# Operational Event Simulation

This script sends the same ChirpStack-shaped decoded uplink accepted by the
I-BEE webhook fallback. It executes the full operational pipeline: payload
contract, adapter, idempotency, temporal checks, context resolution, signal
admissibility, decision policy, and Twin projection.

The device must already exist in PostgreSQL, be attached to a hive, and that
hive must have an operational profile. The event is intentionally rejected if
those preconditions are not true.

From the repository root:

```powershell
.\infra\simulation\Send-OperationalChirpStackEvent.ps1 `
  -DeviceEui "70b3d57ed0061234" `
  -Scenario power-loss
```

Available scenarios are `normal`, `power-loss`, `lid-open`, and `sensor-fault`.
The script generates a new source event ID, current UTC timestamp, and sequence
number for each run, so repeated calls are treated as new operational events.

## Create a demonstration fleet

First list the available beekeepers:

```powershell
docker compose -f .\infra\docker-compose.yml exec db `
  psql -U ibee -d ibee `
  -c "SELECT id, company_name, email FROM apiculteur ORDER BY id;"
```

Then create several hives for one beekeeper and publish one initial event for
each device:

```powershell
.\infra\simulation\Seed-OperationalFleet.ps1 `
  -ApiculteurId 1 `
  -HiveCount 8 `
  -Scenario mixed
```

The script is idempotent for the same beekeeper, prefix, and fleet size. It
creates or reuses the `operational-standard` profile, attaches one deterministic
device to each hive, and executes the complete operational pipeline. Use
`-Scenario normal` when every generated Twin should start in a normal state, or
`-SkipEvents` when only the database context must be prepared.

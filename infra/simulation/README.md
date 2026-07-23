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

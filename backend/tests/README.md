# Backend tests

## Pipeline IoT validé

Le flux couvert est : `RawIoTEnvelope` → contrat source → adaptateur →
`MeasurementCommand` → idempotence → moteur de validation → `ValidationResult`.
Les tests vérifient notamment les décisions `ACCEPTED`, `SUSPICIOUS` et `REJECTED`.

- `unit/`: pure business and mapping tests; no database or network required.
- `integration/`: tests that use PostgreSQL, Kafka, or other infrastructure.
- `functional/`: end-to-end API and user-workflow tests.

Run all tests with pytest from the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest -c backend\pytest.ini
```

Run only the unit tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -c backend\pytest.ini backend\tests\unit
```

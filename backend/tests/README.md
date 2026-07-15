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
# Quality campaign

Run the complete local campaign and import its JUnit evidence into PostgreSQL:

```powershell
.\infra\run_quality_campaign.ps1 -Branch "local"
```

The default mode imports through the running Docker backend and therefore uses
the same PostgreSQL database as the application. Use `-ImportMode local` only
when the local `DATABASE_URL` is configured explicitly. The script always
imports the generated JUnit report, including failed campaigns, then returns
pytest's original exit code.

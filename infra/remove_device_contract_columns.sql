-- Optional cleanup for databases created before the local single-contract design.
-- Run once only after deploying the backend version that no longer uses these columns.

DROP INDEX IF EXISTS ix_device_telemetry_profile;

ALTER TABLE device
    DROP COLUMN IF EXISTS telemetry_profile,
    DROP COLUMN IF EXISTS contract_version;

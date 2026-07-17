-- Provisioning metadata used to select the expected Apicurio contract.
-- Existing devices are treated as IBEE_SENSOR_V1 until explicitly migrated.
ALTER TABLE device
    ADD COLUMN IF NOT EXISTS telemetry_profile VARCHAR(64) NOT NULL DEFAULT 'IBEE_SENSOR_V1';

ALTER TABLE device
    ADD COLUMN IF NOT EXISTS contract_version VARCHAR(32) NOT NULL DEFAULT '1.0.0';

CREATE INDEX IF NOT EXISTS ix_device_telemetry_profile
    ON device (telemetry_profile);

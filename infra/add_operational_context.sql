-- Run once on an existing PostgreSQL database before enabling the operational pipeline.

CREATE TABLE IF NOT EXISTS operational_profile (
    id SERIAL PRIMARY KEY,
    name VARCHAR NOT NULL,
    version VARCHAR NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    configuration JSON NOT NULL DEFAULT '{}'::json,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_operational_profile_name_version UNIQUE (name, version)
);

ALTER TABLE hive
    ADD COLUMN IF NOT EXISTS operational_profile_id INTEGER
    REFERENCES operational_profile(id);

CREATE INDEX IF NOT EXISTS ix_hive_operational_profile_id
    ON hive (operational_profile_id);

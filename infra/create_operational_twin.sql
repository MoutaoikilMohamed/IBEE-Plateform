-- Pillar 3: reliable current operational state and immutable transition history.
CREATE TABLE IF NOT EXISTS operational_twin (
    id BIGSERIAL PRIMARY KEY,
    hive_id BIGINT NOT NULL UNIQUE REFERENCES hive(id),
    device_id BIGINT NOT NULL REFERENCES device(id),
    operational_profile_id BIGINT NOT NULL REFERENCES operational_profile(id),
    global_severity VARCHAR NOT NULL DEFAULT 'NORMAL',
    policy_version VARCHAR NOT NULL DEFAULT 'operational-policy-v1',
    last_source_event_id VARCHAR,
    last_boot_id VARCHAR,
    last_sequence_number INTEGER,
    last_observed_at TIMESTAMPTZ,
    last_projected_at TIMESTAMPTZ,
    revision INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operational_twin_signal (
    id BIGSERIAL PRIMARY KEY,
    twin_id BIGINT NOT NULL REFERENCES operational_twin(id),
    signal_type VARCHAR NOT NULL,
    current_state VARCHAR NOT NULL,
    acquisition_status VARCHAR NOT NULL,
    admissible BOOLEAN NOT NULL DEFAULT FALSE,
    local_state VARCHAR NOT NULL,
    local_severity VARCHAR NOT NULL,
    last_source_event_id VARCHAR,
    last_observed_at TIMESTAMPTZ NOT NULL,
    last_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_operational_twin_signal_type UNIQUE (twin_id, signal_type)
);

CREATE TABLE IF NOT EXISTS operational_twin_event (
    id BIGSERIAL PRIMARY KEY,
    twin_id BIGINT NOT NULL REFERENCES operational_twin(id),
    device_id BIGINT NOT NULL REFERENCES device(id),
    projection_id VARCHAR(36) NOT NULL,
    event_type VARCHAR NOT NULL,
    signal_type VARCHAR,
    previous_value VARCHAR,
    new_value VARCHAR,
    severity VARCHAR NOT NULL,
    reason_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_event_id VARCHAR NOT NULL,
    boot_id VARCHAR NOT NULL,
    sequence_number INTEGER NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    projected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    policy_version VARCHAR NOT NULL
);

CREATE TABLE IF NOT EXISTS operational_decision_trace (
    id BIGSERIAL PRIMARY KEY,
    twin_id BIGINT NOT NULL REFERENCES operational_twin(id),
    hive_id BIGINT NOT NULL REFERENCES hive(id),
    device_id BIGINT NOT NULL REFERENCES device(id),
    source_event_id VARCHAR NOT NULL UNIQUE,
    boot_id VARCHAR NOT NULL,
    sequence_number INTEGER NOT NULL,
    global_severity VARCHAR NOT NULL,
    energy_state VARCHAR NOT NULL,
    energy_severity VARCHAR NOT NULL,
    position_state VARCHAR NOT NULL,
    position_severity VARCHAR NOT NULL,
    lid_state VARCHAR NOT NULL,
    lid_severity VARCHAR NOT NULL,
    primary_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    policy_version VARCHAR NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_operational_twin_event_twin_projected
    ON operational_twin_event (twin_id, projected_at DESC);

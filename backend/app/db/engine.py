from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy import event, text
from sqlmodel import SQLModel

from app.core.settings import settings

engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    echo=settings.env == "local",
)

AsyncSessionLocal = sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def create_db_and_tables() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
        # Ensure the partial index exists on SQLite (dev) — Postgres creates it
        # automatically via Index(..., postgresql_where=...) above, but SQLite
        # needs an explicit CREATE INDEX ... WHERE statement.
        dialect = conn.dialect.name
        if dialect == "sqlite":
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_hive_apiculteur_active "
                "ON hive (apiculteur_id) WHERE deleted_at IS NULL"
            ))
            trace_columns = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(validation_trace)"))).all()
            }
            sqlite_trace_columns = {
                "source": "VARCHAR NOT NULL DEFAULT 'unknown'",
                "ingestion_transport": "VARCHAR NOT NULL DEFAULT 'unknown'",
                "processing_latency_ms": "REAL",
                "ruleset_checksum": "VARCHAR",
            }
            for column, definition in sqlite_trace_columns.items():
                if column not in trace_columns:
                    await conn.execute(text(
                        f"ALTER TABLE validation_trace ADD COLUMN {column} {definition}"
                    ))
            twin_columns = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(hive_twin)"))).all()
            }
            if "reliability_status" not in twin_columns:
                await conn.execute(text(
                    "ALTER TABLE hive_twin ADD COLUMN reliability_status "
                    "VARCHAR NOT NULL DEFAULT 'unknown'"
                ))
            if "recency_policy_version" not in twin_columns:
                await conn.execute(text(
                    "ALTER TABLE hive_twin ADD COLUMN recency_policy_version "
                    "VARCHAR NOT NULL DEFAULT 'twin-recency-v1'"
                ))
            support_columns = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(support_ticket)"))).all()
            }
            if "requester_name" not in support_columns:
                await conn.execute(text(
                    "ALTER TABLE support_ticket ADD COLUMN requester_name VARCHAR(120)"
                ))
            if "requester_email" not in support_columns:
                await conn.execute(text(
                    "ALTER TABLE support_ticket ADD COLUMN requester_email VARCHAR(320)"
                ))
            threshold_columns = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(hive_threshold)"))).all()
            }
            profile_columns = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(threshold_profile)"))).all()
            }
            threshold_band_columns = (
                "temp_normal_max", "temp_warning_max", "temp_degraded_max",
                "hum_normal_max", "hum_warning_max", "hum_degraded_max",
                "battery_normal_min", "battery_warning_min", "battery_degraded_min",
                "sound_normal_max", "sound_warning_max", "sound_degraded_max",
                "weight_normal_max", "weight_warning_max", "weight_degraded_max",
            )
            for column in threshold_band_columns:
                if column not in threshold_columns:
                    await conn.execute(text(
                        f"ALTER TABLE hive_threshold ADD COLUMN {column} REAL"
                    ))
                if column not in profile_columns:
                    await conn.execute(text(
                        f"ALTER TABLE threshold_profile ADD COLUMN {column} REAL"
                    ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_validation_trace_source "
                "ON validation_trace (source)"
            ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_validation_trace_ingestion_transport "
                "ON validation_trace (ingestion_transport)"
            ))
            await conn.execute(text(
                "UPDATE validation_trace "
                "SET source = COALESCE(json_extract(command_payload, '$.source'), 'unknown') "
                "WHERE source = 'unknown'"
            ))
        elif dialect == "postgresql":
            await conn.execute(text(
                "ALTER TABLE hive_twin "
                "ADD COLUMN IF NOT EXISTS reliability_status VARCHAR NOT NULL "
                "DEFAULT 'unknown'"
            ))
            await conn.execute(text(
                "ALTER TABLE hive_twin "
                "ADD COLUMN IF NOT EXISTS recency_policy_version VARCHAR NOT NULL "
                "DEFAULT 'twin-recency-v1'"
            ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_hive_twin_reliability_status "
                "ON hive_twin (reliability_status)"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS idempotency_status VARCHAR NOT NULL "
                "DEFAULT 'not_applicable'"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS idempotency_warning VARCHAR"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS source VARCHAR NOT NULL DEFAULT 'unknown'"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS ingestion_transport VARCHAR NOT NULL DEFAULT 'unknown'"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS processing_latency_ms DOUBLE PRECISION"
            ))
            await conn.execute(text(
                "ALTER TABLE validation_trace "
                "ADD COLUMN IF NOT EXISTS ruleset_checksum VARCHAR"
            ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_validation_trace_source "
                "ON validation_trace (source)"
            ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_validation_trace_ingestion_transport "
                "ON validation_trace (ingestion_transport)"
            ))
            await conn.execute(text(
                "UPDATE validation_trace "
                "SET source = COALESCE(command_payload ->> 'source', 'unknown') "
                "WHERE source = 'unknown'"
            ))
            await conn.execute(text(
                "ALTER TABLE observation_candidate "
                "ADD COLUMN IF NOT EXISTS review_status VARCHAR NOT NULL DEFAULT 'pending'"
            ))
            await conn.execute(text(
                "ALTER TABLE observation_candidate "
                "ADD COLUMN IF NOT EXISTS reviewed_by_id INTEGER"
            ))
            await conn.execute(text(
                "ALTER TABLE observation_candidate "
                "ADD COLUMN IF NOT EXISTS review_note TEXT"
            ))
            await conn.execute(text(
                "ALTER TABLE observation_candidate "
                "ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITH TIME ZONE"
            ))
            await conn.execute(text(
                "ALTER TABLE messages "
                "ALTER COLUMN content TYPE TEXT, "
                "ALTER COLUMN attachment_url TYPE TEXT"
            ))
            await conn.execute(text(
                "ALTER TABLE apiculteur "
                "ADD COLUMN IF NOT EXISTS profile_picture_id INTEGER"
            ))
            await conn.execute(text(
                "ALTER TABLE apiculteur "
                "ADD COLUMN IF NOT EXISTS profile_photo_url VARCHAR"
            ))
            await conn.execute(text(
                "ALTER TABLE apiculteur "
                "ADD COLUMN IF NOT EXISTS apiary_locations JSON DEFAULT '[]'::json"
            ))
            await conn.execute(text(
                'ALTER TABLE "user" '
                "ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0"
            ))
            await conn.execute(text(
                'ALTER TABLE "user" '
                "ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE"
            ))
            await conn.execute(text(
                'ALTER TABLE "user" '
                "ADD COLUMN IF NOT EXISTS profile_picture_id INTEGER"
            ))
            await conn.execute(text(
                'ALTER TABLE "user" '
                "ADD COLUMN IF NOT EXISTS profile_photo_url VARCHAR"
            ))
            await conn.execute(text(
                "ALTER TABLE support_ticket "
                "ALTER COLUMN created_by_id DROP NOT NULL"
            ))
            await conn.execute(text(
                "ALTER TABLE support_ticket "
                "ADD COLUMN IF NOT EXISTS requester_name VARCHAR(120)"
            ))
            await conn.execute(text(
                "ALTER TABLE support_ticket "
                "ADD COLUMN IF NOT EXISTS requester_email VARCHAR(320)"
            ))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_support_ticket_requester_email "
                "ON support_ticket (requester_email)"
            ))
            for table_name in ("hive_threshold", "threshold_profile"):
                for column in (
                    "temp_normal_max", "temp_warning_max", "temp_degraded_max",
                    "hum_normal_max", "hum_warning_max", "hum_degraded_max",
                    "battery_normal_min", "battery_warning_min", "battery_degraded_min",
                    "sound_normal_max", "sound_warning_max", "sound_degraded_max",
                    "weight_normal_max", "weight_warning_max", "weight_degraded_max",
                ):
                    await conn.execute(text(
                        f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {column} DOUBLE PRECISION"
                    ))
                # Profiles created before explicit severity bands existed retain
                # their legacy values. Fill only missing bands so a later edit
                # always starts from persisted values rather than UI fallbacks.
                await conn.execute(text(
                    f"""
                    UPDATE {table_name}
                    SET
                        temp_normal_max = COALESCE(temp_normal_max, temp_attention, 35.0),
                        temp_warning_max = COALESCE(temp_warning_max, 38.0),
                        temp_degraded_max = COALESCE(temp_degraded_max, temp_urgente, 40.0),
                        hum_normal_max = COALESCE(hum_normal_max, hum_attention, 70.0),
                        hum_warning_max = COALESCE(hum_warning_max, 75.0),
                        hum_degraded_max = COALESCE(hum_degraded_max, hum_urgente, 80.0),
                        battery_normal_min = COALESCE(battery_normal_min, 3.8),
                        battery_warning_min = COALESCE(battery_warning_min, battery_v, 3.6),
                        battery_degraded_min = COALESCE(battery_degraded_min, 3.4),
                        sound_normal_max = COALESCE(sound_normal_max, 70.0),
                        sound_warning_max = COALESCE(sound_warning_max, sound_level, 80.0),
                        sound_degraded_max = COALESCE(sound_degraded_max, 90.0),
                        weight_normal_max = COALESCE(weight_normal_max, 1.0),
                        weight_warning_max = COALESCE(weight_warning_max, weight_drop_kg, 2.0),
                        weight_degraded_max = COALESCE(weight_degraded_max, 3.0)
                    WHERE
                        temp_normal_max IS NULL OR temp_warning_max IS NULL OR temp_degraded_max IS NULL
                        OR hum_normal_max IS NULL OR hum_warning_max IS NULL OR hum_degraded_max IS NULL
                        OR battery_normal_min IS NULL OR battery_warning_min IS NULL OR battery_degraded_min IS NULL
                        OR sound_normal_max IS NULL OR sound_warning_max IS NULL OR sound_degraded_max IS NULL
                        OR weight_normal_max IS NULL OR weight_warning_max IS NULL OR weight_degraded_max IS NULL
                    """
                ))


async def get_session():
    async with AsyncSessionLocal() as session:
        yield session

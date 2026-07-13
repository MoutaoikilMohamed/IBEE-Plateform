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
        elif dialect == "postgresql":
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


async def get_session():
    async with AsyncSessionLocal() as session:
        yield session

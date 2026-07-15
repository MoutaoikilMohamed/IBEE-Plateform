from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import ValidationRuleset
from app.validation.rule_catalog import (
    DEFAULT_RULESET,
    RuleSetConfiguration,
    ruleset_snapshot,
)


_active_ruleset = DEFAULT_RULESET


def get_active_ruleset() -> RuleSetConfiguration:
    """Return the immutable in-memory snapshot used by ValidationEngine."""
    return _active_ruleset


async def initialize_active_ruleset(session: AsyncSession) -> RuleSetConfiguration:
    """Load the active DB snapshot once, seeding the versioned default if absent."""
    global _active_ruleset

    row = (await session.execute(
        select(ValidationRuleset)
        .where(ValidationRuleset.status == "active")
        .order_by(ValidationRuleset.activated_at.desc())
        .limit(1)
    )).scalars().first()

    if row is None:
        row = ValidationRuleset(
            version=DEFAULT_RULESET.version,
            status="active",
            checksum=DEFAULT_RULESET.checksum(),
            configuration=ruleset_snapshot(DEFAULT_RULESET),
            activated_at=datetime.now(timezone.utc),
        )
        session.add(row)
        await session.flush()

    loaded = RuleSetConfiguration.model_validate(row.configuration)
    calculated_checksum = loaded.checksum()
    if row.checksum != calculated_checksum:
        raise RuntimeError(
            f"ruleset checksum mismatch for version '{row.version}'"
        )
    _active_ruleset = loaded
    return loaded

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.models import PasswordResetToken, User


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def is_expired(expires_at: datetime, now: datetime | None = None) -> bool:
    reference = now or _utcnow()
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)
    return reference >= expires_at


class PasswordResetService:
    def __init__(
        self,
        session: AsyncSession,
        *,
        ttl_minutes: int,
        resend_cooldown_seconds: int,
    ) -> None:
        self._session = session
        self._ttl = timedelta(minutes=ttl_minutes)
        self._cooldown = timedelta(seconds=resend_cooldown_seconds)

    async def issue_for(self, user: User) -> str | None:
        now = _utcnow()
        recent = (
            await self._session.execute(
                select(PasswordResetToken)
                .where(
                    PasswordResetToken.user_id == user.id,
                    PasswordResetToken.used_at.is_(None),
                    PasswordResetToken.expires_at > now,
                    PasswordResetToken.created_at >= now - self._cooldown,
                )
                .order_by(PasswordResetToken.created_at.desc())
                .limit(1)
            )
        ).scalars().first()
        if recent is not None:
            return None

        await self._session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )

        raw_token = secrets.token_urlsafe(32)
        self._session.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_reset_token(raw_token),
                expires_at=now + self._ttl,
            )
        )
        await self._session.flush()
        return raw_token

    async def consume(self, raw_token: str, new_password: str) -> User | None:
        token_hash = hash_reset_token(raw_token)
        entry = (
            await self._session.execute(
                select(PasswordResetToken)
                .where(PasswordResetToken.token_hash == token_hash)
                .with_for_update()
            )
        ).scalars().first()

        if entry is None or entry.used_at is not None or is_expired(entry.expires_at):
            return None

        user = (
            await self._session.execute(
                select(User).where(User.id == entry.user_id).with_for_update()
            )
        ).scalars().first()
        if user is None:
            return None

        now = _utcnow()
        user.hashed_password = hash_password(new_password)
        entry.used_at = now
        self._session.add(user)
        self._session.add(entry)
        await self._session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        await self._session.flush()
        return user

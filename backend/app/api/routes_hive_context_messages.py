from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field as PydanticField
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, require_hive_access
from app.db.engine import get_session
from app.models.models import Hive, HiveContextMessage, User

router = APIRouter()

_ALLOWED_CONTEXT_TYPES = {
    "SIGNAL",
    "PLAYBACK_STATE",
}

_ALLOWED_ROLES = {
    "user",
    "supervisor",
    "admin",
    "superuser",
}


class HiveContextSnapshotIn(BaseModel):
    type: str
    label: str
    state: str | None = None
    captured_at: datetime | None = None
    payload: dict[str, Any] = PydanticField(default_factory=dict)


class HiveContextMessageCreate(BaseModel):
    body: str = PydanticField(default="", max_length=4000)
    contexts: list[HiveContextSnapshotIn] = PydanticField(default_factory=list)


async def _get_hive_or_404(
    hive_id: int,
    session: AsyncSession,
) -> Hive:
    hive = (
        await session.execute(
            select(Hive).where(
                Hive.id == hive_id,
                Hive.deleted_at.is_(None),
            )
        )
    ).scalars().first()

    if hive is None:
        raise HTTPException(
            status_code=404,
            detail="Ruche introuvable",
        )

    return hive


def _require_exchange_role(current: dict) -> None:
    role = str(current.get("role") or "").lower()

    if role not in _ALLOWED_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Cet espace est réservé à l'apiculteur et à la supervision.",
        )


def _author_payload(
    user: User | None,
    fallback_id: int | None = None,
) -> dict[str, Any]:

    if user is None:
        return {
            "id": fallback_id,
            "name": "Utilisateur I-BEE",
            "role": None,
        }

    role = (
        user.role.value
        if hasattr(user.role, "value")
        else str(user.role)
    )

    return {
        "id": user.id,
        "name": user.full_name or user.email,
        "role": role,
    }


def _message_payload(
    row: HiveContextMessage,
    author: User | None,
) -> dict[str, Any]:

    return {
        "id": row.id,
        "hive_id": row.hive_id,
        "body": row.body,
        "contexts": row.contexts or [],
        "author": _author_payload(
            author,
            row.author_id,
        ),
        "created_at": (
            row.created_at.isoformat()
            if row.created_at
            else None
        ),
    }


@router.get("/hives/{hive_id}/context-messages")
async def list_hive_context_messages(
    hive_id: int,
    limit: int = Query(default=100, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
) -> dict[str, Any]:

    hive = await _get_hive_or_404(
        hive_id,
        session,
    )

    require_hive_access(current, hive)
    _require_exchange_role(current)

    rows = (
        await session.execute(
            select(
                HiveContextMessage,
                User,
            )
            .join(
                User,
                User.id == HiveContextMessage.author_id,
            )
            .where(
                HiveContextMessage.hive_id == hive_id,
            )
            .order_by(
                HiveContextMessage.created_at.asc(),
                HiveContextMessage.id.asc(),
            )
            .limit(limit)
        )
    ).all()

    return {
        "hive_id": hive.id,
        "hive_name": hive.name,
        "items": [
            _message_payload(message, author)
            for message, author in rows
        ],
    }


@router.post(
    "/hives/{hive_id}/context-messages",
    status_code=201,
)
async def create_hive_context_message(
    hive_id: int,
    request: HiveContextMessageCreate,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
) -> dict[str, Any]:

    hive = await _get_hive_or_404(
        hive_id,
        session,
    )

    require_hive_access(current, hive)
    _require_exchange_role(current)

    body = request.body.strip()

    if not body and not request.contexts:
        raise HTTPException(
            status_code=422,
            detail="Message vide",
        )

    snapshots: list[dict[str, Any]] = []

    # Maximum 4 contextes par message :
    # on garde la fonctionnalité volontairement légère.
    for context in request.contexts[:4]:

        context_type = str(
            context.type or ""
        ).upper()

        if context_type not in _ALLOWED_CONTEXT_TYPES:
            raise HTTPException(
                status_code=422,
                detail="Type de contexte invalide",
            )

        snapshots.append({
            "type": context_type,
            "label": context.label.strip()[:120],
            "state": (
                context.state[:80]
                if context.state
                else None
            ),
            "captured_at": (
                context.captured_at.isoformat()
                if context.captured_at
                else None
            ),
            "payload": context.payload,
        })

    row = HiveContextMessage(
        hive_id=hive_id,
        author_id=current["user_id"],
        body=body,
        contexts=snapshots,
    )

    session.add(row)

    await session.commit()
    await session.refresh(row)

    author = await session.get(
        User,
        row.author_id,
    )

    return _message_payload(
        row,
        author,
    )

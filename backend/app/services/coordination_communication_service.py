"""Business communication primitives shared by coordination routes.

The module deliberately keeps conversation storage separate from the legacy
support chat. A coordination conversation is always attached to a real hive
and may additionally reference an incident or anomaly.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import (
    CoordinationConversation,
    CoordinationMessage,
    CoordinationNotification,
)


def utcnow() -> datetime:
    return datetime.now().astimezone()


def add_system_message(
    session: AsyncSession,
    *,
    conversation: CoordinationConversation | None,
    body: str,
) -> CoordinationMessage | None:
    if conversation is None:
        return None
    conversation.last_message_at = utcnow()
    conversation.updated_at = utcnow()
    message = CoordinationMessage(
        conversation_id=conversation.id,
        sender_id=None,
        kind="SYSTEM",
        body=body,
    )
    session.add(conversation)
    session.add(message)
    return message


def notify(
    session: AsyncSession,
    *,
    recipient_id: int,
    kind: str,
    title: str,
    body: str,
    conversation: CoordinationConversation | None = None,
    incident_id: int | None = None,
) -> None:
    session.add(CoordinationNotification(
        recipient_id=recipient_id,
        conversation_id=conversation.id if conversation else None,
        incident_id=incident_id,
        kind=kind,
        title=title,
        body=body,
    ))

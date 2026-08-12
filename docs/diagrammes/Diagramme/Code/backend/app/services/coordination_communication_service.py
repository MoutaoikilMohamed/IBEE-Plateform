"""Business communication primitives shared by coordination routes.

The module deliberately keeps conversation storage separate from the legacy
support chat. A coordination conversation is always attached to a real hive
and may additionally reference an incident, anomaly, or local verification.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import (
    CoordinationConversation,
    CoordinationMessage,
    CoordinationNotification,
    LocalVerificationRequest,
    OperationalIncident,
)


def utcnow() -> datetime:
    return datetime.now().astimezone()


def conversation_reference(verification_reference: str) -> str:
    return f"CONV-{verification_reference}"


async def create_verification_conversation(
    session: AsyncSession,
    *,
    verification: LocalVerificationRequest,
    incident: OperationalIncident,
    supervisor_id: int,
    farmer_id: int,
    signal_type: str | None,
    initial_message: str | None,
) -> CoordinationConversation:
    """Create the conversation, first system entry and farmer notification.

    The caller owns the transaction. This makes request creation and its
    communication context atomic from the product point of view.
    """
    conversation = CoordinationConversation(
        reference=conversation_reference(verification.reference),
        hive_id=verification.hive_id,
        incident_id=incident.id,
        anomaly_id=verification.anomaly_id,
        verification_request_id=verification.id,
        supervisor_id=supervisor_id,
        farmer_id=farmer_id,
        signal_type=signal_type,
        title=f"Vérification locale · {verification.reference}",
    )
    session.add(conversation)
    await session.flush()

    context = f"Demande {verification.reference} créée pour l'incident {incident.reference}."
    session.add(CoordinationMessage(
        conversation_id=conversation.id,
        sender_id=None,
        kind="SYSTEM",
        body=context,
    ))
    if initial_message:
        session.add(CoordinationMessage(
            conversation_id=conversation.id,
            sender_id=supervisor_id,
            kind="USER",
            body=initial_message.strip(),
        ))
    session.add(CoordinationNotification(
        recipient_id=farmer_id,
        conversation_id=conversation.id,
        incident_id=incident.id,
        verification_id=verification.id,
        kind="LOCAL_VERIFICATION_REQUESTED",
        title="Nouvelle vérification locale",
        body=f"Une vérification est demandée pour la ruche concernée par {incident.reference}.",
    ))
    return conversation


async def find_verification_conversation(
    session: AsyncSession, verification_id: int
) -> CoordinationConversation | None:
    return (await session.execute(
        select(CoordinationConversation).where(
            CoordinationConversation.verification_request_id == verification_id
        )
    )).scalars().first()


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
    verification_id: int | None = None,
) -> None:
    session.add(CoordinationNotification(
        recipient_id=recipient_id,
        conversation_id=conversation.id if conversation else None,
        incident_id=incident_id,
        verification_id=verification_id,
        kind=kind,
        title=title,
        body=body,
    ))

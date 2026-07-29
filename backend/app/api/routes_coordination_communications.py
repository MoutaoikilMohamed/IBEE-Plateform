"""Contextual supervisor/farmer communication and actionable notifications."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.technician_access import require_supervisor_access
from app.core.dependencies import get_current_user
from app.core.security import decode_token
from app.db.engine import AsyncSessionLocal, get_session
from app.models.models import (
    CoordinationConversation,
    CoordinationMessage,
    CoordinationNotification,
    Hive,
    OperationalIncident,
    User,
)
from app.services.coordination_communication_service import notify, utcnow


router = APIRouter()


class CoordinationMessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    client_message_id: str | None = Field(default=None, max_length=120)
    attachment_type: Literal["image", "document"] | None = None
    attachment_url: str | None = Field(default=None, max_length=2000)


class ReadRequest(BaseModel):
    notification_ids: list[int] = Field(default_factory=list, max_length=100)


def _role(current: dict) -> str:
    return str(current.get("role", "")).lower()


def _is_supervisor(current: dict) -> bool:
    return _role(current) in {"supervisor", "admin", "superuser"}


def _is_privileged(current: dict) -> bool:
    return _role(current) in {"admin", "superuser"}


def _message_payload(row: CoordinationMessage, author: User | None = None) -> dict[str, Any]:
    return {
        "id": row.id,
        "kind": row.kind,
        "body": row.body,
        "attachment_type": row.attachment_type,
        "attachment_url": row.attachment_url,
        "sender": None if author is None else {
            "id": author.id,
            "name": author.full_name or author.email,
            "role": author.role.value if hasattr(author.role, "value") else str(author.role),
        },
        "created_at": row.created_at.isoformat(),
    }


async def _conversation_payload(session: AsyncSession, row: CoordinationConversation, *, include_messages: bool = False) -> dict[str, Any]:
    hive = await session.get(Hive, row.hive_id)
    incident = await session.get(OperationalIncident, row.incident_id) if row.incident_id else None
    supervisor = await session.get(User, row.supervisor_id)
    farmer = await session.get(User, row.farmer_id)
    message_count = (await session.execute(
        select(func.count(CoordinationMessage.id)).where(
            CoordinationMessage.conversation_id == row.id
        )
    )).scalar_one()
    payload: dict[str, Any] = {
        "reference": row.reference,
        "hive_id": row.hive_id,
        "hive_name": hive.name if hive else f"Ruche #{row.hive_id}",
        "incident_reference": incident.reference if incident else None,
        "verification_request_id": row.verification_request_id,
        "signal_type": row.signal_type,
        "title": row.title,
        "status": row.status,
        "supervisor": {"id": supervisor.id, "name": supervisor.full_name or supervisor.email} if supervisor else None,
        "farmer": {"id": farmer.id, "name": farmer.full_name or farmer.email} if farmer else None,
        "last_message_at": row.last_message_at.isoformat(),
        "created_at": row.created_at.isoformat(),
        "message_count": message_count,
    }
    if include_messages:
        rows = (await session.execute(
            select(CoordinationMessage, User)
            .outerjoin(User, User.id == CoordinationMessage.sender_id)
            .where(CoordinationMessage.conversation_id == row.id)
            .order_by(CoordinationMessage.created_at.asc())
        )).all()
        payload["messages"] = [_message_payload(message, author) for message, author in rows]
    return payload


async def _get_conversation_or_404(session: AsyncSession, reference: str) -> CoordinationConversation:
    row = (await session.execute(
        select(CoordinationConversation).where(CoordinationConversation.reference == reference)
    )).scalars().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Conversation introuvable")
    return row


def _require_conversation_access(row: CoordinationConversation, current: dict) -> None:
    if _is_privileged(current):
        return
    if _is_supervisor(current) and row.supervisor_id == current["user_id"]:
        return
    if _role(current) == "user" and row.farmer_id == current["user_id"]:
        return
    raise HTTPException(status_code=403, detail="Accès refusé à cette conversation")


class CoordinationConnectionManager:
    """Same FastAPI WebSocket pattern as support chat, scoped by conversation."""

    def __init__(self) -> None:
        self.active: dict[str, set[WebSocket]] = {}

    async def connect(self, reference: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active.setdefault(reference, set()).add(websocket)

    def disconnect(self, reference: str, websocket: WebSocket) -> None:
        sockets = self.active.get(reference)
        if sockets:
            sockets.discard(websocket)
            if not sockets:
                self.active.pop(reference, None)

    async def publish(self, reference: str, event: dict[str, Any]) -> None:
        for socket in list(self.active.get(reference, set())):
            try:
                await socket.send_json(event)
            except RuntimeError:
                self.disconnect(reference, socket)


manager = CoordinationConnectionManager()


@router.get("/conversations")
async def list_conversations(
    status: str | None = None,
    limit: int = Query(default=30, ge=1, le=100),
    current: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    statement = select(CoordinationConversation).order_by(CoordinationConversation.last_message_at.desc()).limit(limit)
    if not _is_privileged(current):
        if _is_supervisor(current):
            statement = statement.where(CoordinationConversation.supervisor_id == current["user_id"])
        else:
            statement = statement.where(CoordinationConversation.farmer_id == current["user_id"])
    if status:
        statement = statement.where(CoordinationConversation.status == status)
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [await _conversation_payload(session, row) for row in rows]}


@router.get("/conversations/{reference}")
async def get_conversation(
    reference: str,
    current: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    conversation = await _get_conversation_or_404(session, reference)
    _require_conversation_access(conversation, current)
    return await _conversation_payload(session, conversation, include_messages=True)


@router.post("/conversations/{reference}/messages", status_code=201)
async def send_conversation_message(
    reference: str,
    request: CoordinationMessageCreate,
    current: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    conversation = await _get_conversation_or_404(session, reference)
    _require_conversation_access(conversation, current)
    if request.attachment_type and not request.attachment_url:
        raise HTTPException(status_code=422, detail="La pièce jointe doit posséder une URL")
    if request.client_message_id:
        existing = (await session.execute(
            select(CoordinationMessage).where(
                CoordinationMessage.conversation_id == conversation.id,
                CoordinationMessage.client_message_id == request.client_message_id,
            )
        )).scalars().first()
        if existing:
            author = await session.get(User, existing.sender_id) if existing.sender_id else None
            return _message_payload(existing, author)
    message = CoordinationMessage(
        conversation_id=conversation.id,
        sender_id=current["user_id"],
        kind="USER",
        body=request.body.strip(),
        attachment_type=request.attachment_type,
        attachment_url=request.attachment_url,
        client_message_id=request.client_message_id,
    )
    conversation.last_message_at = utcnow()
    conversation.updated_at = utcnow()
    session.add(conversation)
    session.add(message)
    other_party = conversation.farmer_id if current["user_id"] == conversation.supervisor_id else conversation.supervisor_id
    notify(
        session,
        recipient_id=other_party,
        kind="COORDINATION_MESSAGE",
        title="Nouveau message de coordination",
        body=f"Un nouveau message concerne {conversation.title}.",
        conversation=conversation,
        incident_id=conversation.incident_id,
        verification_id=conversation.verification_request_id,
    )
    await session.commit()
    await session.refresh(message)
    author = await session.get(User, message.sender_id)
    payload = _message_payload(message, author)
    await manager.publish(reference, {"type": "coordination_message", "message": payload})
    return payload


@router.get("/notifications")
async def list_notifications(
    unread_only: bool = False,
    current: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    statement = select(CoordinationNotification).where(
        CoordinationNotification.recipient_id == current["user_id"]
    ).order_by(CoordinationNotification.created_at.desc()).limit(60)
    if unread_only:
        statement = statement.where(CoordinationNotification.read_at.is_(None))
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [{
        "id": row.id, "kind": row.kind, "title": row.title, "body": row.body,
        "conversation_id": row.conversation_id, "incident_id": row.incident_id,
        "verification_id": row.verification_id, "read_at": row.read_at.isoformat() if row.read_at else None,
        "created_at": row.created_at.isoformat(),
    } for row in rows]}


@router.post("/notifications/read")
async def mark_notifications_read(
    request: ReadRequest,
    current: dict = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, int]:
    statement = select(CoordinationNotification).where(
        CoordinationNotification.recipient_id == current["user_id"],
        CoordinationNotification.read_at.is_(None),
    )
    if request.notification_ids:
        statement = statement.where(CoordinationNotification.id.in_(request.notification_ids))
    rows = (await session.execute(statement)).scalars().all()
    for row in rows:
        row.read_at = utcnow()
        session.add(row)
    await session.commit()
    return {"updated": len(rows)}


@router.websocket("/ws/coordination/conversations/{reference}")
async def conversation_ws(websocket: WebSocket, reference: str, token: str = Query(...)) -> None:
    try:
        current = decode_token(token)
    except Exception:
        await websocket.close(code=1008)
        return
    async with AsyncSessionLocal() as session:
        conversation = await _get_conversation_or_404(session, reference)
        try:
            _require_conversation_access(conversation, current)
        except HTTPException:
            await websocket.close(code=1008)
            return
    await manager.connect(reference, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(reference, websocket)

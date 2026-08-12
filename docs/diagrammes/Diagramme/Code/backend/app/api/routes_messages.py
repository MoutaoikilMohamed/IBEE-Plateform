# backend/app/api/routes_messages.py
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import delete, func, select
from app.db.engine import get_session
from app.models.models import Message, User
from app.core.security import decode_token
from app.core.dependencies import get_current_user
from app.api.schemas import MessageCreate

router = APIRouter()


def _message_payload(message: Message) -> dict:
    return {
        "id": message.id,
        "discussion_id": message.discussion_id,
        "sender_id": message.sender_id,
        "sender_type": message.sender_type,
        "content": message.content,
        "attachment_type": message.attachment_type,
        "attachment_url": message.attachment_url,
        "latitude": message.latitude,
        "longitude": message.longitude,
        "created_at": message.created_at.isoformat() if message.created_at else None,
    }


def _sender_type(current_user: dict) -> str:
    return "support" if str(current_user.get("role", "")).lower() == "superuser" else "user"


def _can_access_discussion(current_user: dict, discussion_id: int) -> bool:
    return (
        str(current_user.get("role", "")).lower() == "superuser"
        or current_user.get("user_id") == discussion_id
    )


def _require_discussion_access(current_user: dict, discussion_id: int) -> None:
    if not _can_access_discussion(current_user, discussion_id):
        raise HTTPException(status_code=403, detail="Accès refusé à cette discussion")


def _require_discussion_admin(current_user: dict) -> None:
    if str(current_user.get("role", "")).lower() != "superuser":
        raise HTTPException(status_code=403, detail="Accès refusé")


class DiscussionConnectionManager:
    def __init__(self) -> None:
        self.active: dict[int, set[WebSocket]] = {}
        self.overview: set[WebSocket] = set()

    async def connect(self, discussion_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active.setdefault(discussion_id, set()).add(websocket)

    def disconnect(self, discussion_id: int, websocket: WebSocket) -> None:
        sockets = self.active.get(discussion_id)
        if not sockets:
            return
        sockets.discard(websocket)
        if not sockets:
            self.active.pop(discussion_id, None)

    async def connect_overview(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.overview.add(websocket)

    def disconnect_overview(self, websocket: WebSocket) -> None:
        self.overview.discard(websocket)

    async def broadcast(self, discussion_id: int, message: Message) -> None:
        sockets = list(self.active.get(discussion_id, set()))
        for websocket in sockets:
            try:
                await websocket.send_json({"type": "message", "message": _message_payload(message)})
            except RuntimeError:
                self.disconnect(discussion_id, websocket)

        for websocket in list(self.overview):
            try:
                await websocket.send_json({"type": "discussion_updated", "message": _message_payload(message)})
            except RuntimeError:
                self.disconnect_overview(websocket)

    async def broadcast_deleted(self, discussion_id: int) -> None:
        for websocket in list(self.active.get(discussion_id, set())):
            try:
                await websocket.send_json({"type": "discussion_deleted", "discussion_id": discussion_id})
            except RuntimeError:
                self.disconnect(discussion_id, websocket)

        for websocket in list(self.overview):
            try:
                await websocket.send_json({"type": "discussion_deleted", "discussion_id": discussion_id})
            except RuntimeError:
                self.disconnect_overview(websocket)


manager = DiscussionConnectionManager()


@router.get("/discussions")
async def list_discussions(
    session: AsyncSession = Depends(get_session),
    current_user: dict = Depends(get_current_user),
):
    latest_subq = (
        select(
            Message.discussion_id.label("discussion_id"),
            func.max(Message.created_at).label("last_created_at"),
        )
        .group_by(Message.discussion_id)
        .subquery()
    )

    stmt = (
        select(Message, User)
        .join(
            latest_subq,
            (Message.discussion_id == latest_subq.c.discussion_id)
            & (Message.created_at == latest_subq.c.last_created_at),
        )
        .outerjoin(User, User.id == Message.discussion_id)
        .order_by(Message.created_at.desc())
    )

    if str(current_user.get("role", "")).lower() != "superuser":
        stmt = stmt.where(Message.discussion_id == current_user["user_id"])

    rows = (await session.execute(stmt)).all()
    return [
        {
            "discussion_id": message.discussion_id,
            "user_id": user.id if user else message.discussion_id,
            "user_email": user.email if user else f"Utilisateur #{message.discussion_id}",
            "user_role": user.role.value if user and hasattr(user.role, "value") else str(user.role) if user else None,
            "last_message": _message_payload(message),
        }
        for message, user in rows
    ]


@router.get("/discussions/{discussion_id}/messages", response_model=List[Message])
async def get_messages(
    discussion_id: int,
    session: AsyncSession = Depends(get_session),
    current_user: dict = Depends(get_current_user)
):
    _require_discussion_access(current_user, discussion_id)
    stmt = select(Message).where(Message.discussion_id == discussion_id).order_by(Message.created_at.asc())
    result = await session.execute(stmt)
    return result.scalars().all()


@router.post("/messages", response_model=Message)
async def send_message(
    payload: MessageCreate,
    session: AsyncSession = Depends(get_session),
    current_user: dict = Depends(get_current_user)
):
    _require_discussion_access(current_user, payload.discussion_id)
    if not payload.content and not payload.attachment_url and payload.latitude is None:
        raise HTTPException(status_code=422, detail="Message vide")
    if payload.attachment_type and payload.attachment_type not in {"image", "document", "location"}:
        raise HTTPException(status_code=422, detail="Type de pièce jointe invalide")
    if payload.attachment_type == "location" and (payload.latitude is None or payload.longitude is None):
        raise HTTPException(status_code=422, detail="Coordonnées de localisation manquantes")

    new_message = Message(
        **payload.model_dump(),
        sender_id=current_user["user_id"],
        sender_type=_sender_type(current_user),
    )
    session.add(new_message)
    await session.commit()
    await session.refresh(new_message)
    await manager.broadcast(new_message.discussion_id, new_message)
    return new_message


@router.delete("/discussions/{discussion_id}", status_code=204)
async def delete_discussion(
    discussion_id: int,
    session: AsyncSession = Depends(get_session),
    current_user: dict = Depends(get_current_user),
):
    _require_discussion_admin(current_user)

    result = await session.execute(select(Message.id).where(Message.discussion_id == discussion_id).limit(1))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Discussion introuvable")

    await session.execute(delete(Message).where(Message.discussion_id == discussion_id))
    await session.commit()
    await manager.broadcast_deleted(discussion_id)


@router.websocket("/ws/discussions/{discussion_id}")
async def discussion_ws(
    websocket: WebSocket,
    discussion_id: int,
    token: str = Query(...),
):
    try:
        payload = decode_token(token)
    except Exception:
        await websocket.close(code=1008)
        return
    if not _can_access_discussion(payload, discussion_id):
        await websocket.close(code=1008)
        return

    await manager.connect(discussion_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(discussion_id, websocket)


@router.websocket("/ws/discussions")
async def discussions_overview_ws(
    websocket: WebSocket,
    token: str = Query(...),
):
    try:
        payload = decode_token(token)
    except Exception:
        await websocket.close(code=1008)
        return

    if str(payload.get("role", "")).lower() != "superuser":
        await websocket.close(code=1008)
        return

    await manager.connect_overview(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_overview(websocket)

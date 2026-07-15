"""
app/api/routes_support.py
─────────────────────────
Support ticket endpoints.

Role matrix
-----------
  admin / user  → create, list-own, get-own, update-own (while ouvert)
  superuser     → list-all (with filters), get-any, respond, patch-status, delete
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status as http_status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import (
    SupportTicketCreate,
    SupportTicketOut,
    PublicSupportContactIn,
    SupportTicketRespond,
    SupportTicketStatusPatch,
    SupportTicketUpdate,
)
from app.core.dependencies import get_current_user, require_min_role
from app.core.settings import settings
from app.db.engine import get_session
from app.models.models import SupportTicket, TicketStatus, User
from app.services.email_service import (
    EmailDeliveryError,
    EmailService,
    get_email_service,
)

router = APIRouter(prefix="/support", tags=["support"])
logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def _get_ticket_or_404(ticket_id: int, session: AsyncSession) -> SupportTicket:
    row = (await session.execute(
        select(SupportTicket).where(SupportTicket.id == ticket_id)
    )).scalars().first()
    if not row:
        raise HTTPException(status_code=404, detail="Ticket introuvable")
    return row


async def _enrich(ticket: SupportTicket, session: AsyncSession) -> dict:
    """Manually fetch related users and return a dict for SupportTicketOut."""
    async def get_user(uid):
        if uid is None:
            return None
        u = (await session.execute(
            select(User).where(User.id == uid)
        )).scalars().first()
        if not u:
            return None
        return {"id": u.id, "email": u.email, "nom": None, "prenom": None}

    data = ticket.model_dump()
    data["created_by"]  = await get_user(ticket.created_by_id)
    data["assigned_to"] = await get_user(ticket.assigned_to_id)
    return data


# ── CREATE ────────────────────────────────────────────────────────────────────

@router.post("/contact", status_code=http_status.HTTP_202_ACCEPTED)
async def create_public_contact(
    payload: PublicSupportContactIn,
    session: AsyncSession = Depends(get_session),
    email_service: EmailService = Depends(get_email_service),
):
    """Receive a pre-auth support request without requiring an application user."""
    generic_response = {"message": "Votre demande a été transmise au support I-BEE."}
    if payload.website:
        return generic_response

    requester_email = str(payload.email).strip().lower()
    now = _utcnow()
    recent_ticket = (
        await session.execute(
            select(SupportTicket.id)
            .where(
                SupportTicket.created_by_id.is_(None),
                SupportTicket.requester_email == requester_email,
                SupportTicket.created_at
                >= now - timedelta(seconds=settings.support_contact_cooldown_seconds),
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    if recent_ticket is not None:
        return generic_response

    requester_name = payload.name.strip()
    ticket = SupportTicket(
        title=f"Contact de {requester_name}",
        description=payload.message.strip(),
        requester_name=requester_name,
        requester_email=requester_email,
        status=TicketStatus.ouvert,
    )
    session.add(ticket)
    await session.commit()

    try:
        await email_service.send_support_acknowledgement(
            requester_email,
            requester_name,
        )
    except EmailDeliveryError:
        logger.exception("Support acknowledgement delivery failed for ticket_id=%s", ticket.id)

    return generic_response

@router.post("", response_model=SupportTicketOut, status_code=201)
async def create_ticket(
    payload : SupportTicketCreate,
    session : AsyncSession = Depends(get_session),
    current : dict         = Depends(get_current_user),
):
    ticket = SupportTicket(
        **payload.model_dump(),
        created_by_id = current["user_id"],
        apiculteur_id = current.get("apiculteur_id"),
        status        = TicketStatus.ouvert,
    )
    session.add(ticket)
    await session.commit()
    await session.refresh(ticket)
    return SupportTicketOut(**await _enrich(ticket, session))


# ── LIST ──────────────────────────────────────────────────────────────────────

@router.get("", response_model=List[SupportTicketOut])
async def list_tickets(
    status        : Optional[TicketStatus] = Query(default=None),
    type          : Optional[str]          = Query(default=None),
    priority      : Optional[str]          = Query(default=None),
    apiculteur_id : Optional[int]          = Query(default=None),
    skip          : int                    = Query(default=0, ge=0),
    limit         : int                    = Query(default=50, ge=1, le=200),
    session       : AsyncSession           = Depends(get_session),
    current       : dict                   = Depends(get_current_user),
):
    q = select(SupportTicket)

    if current["role"] != "superuser":
        q = q.where(SupportTicket.created_by_id == current["user_id"])
    else:
        if apiculteur_id is not None:
            q = q.where(SupportTicket.apiculteur_id == apiculteur_id)

    if status is not None:
        q = q.where(SupportTicket.status == status)
    if type is not None:
        q = q.where(SupportTicket.type == type)
    if priority is not None:
        q = q.where(SupportTicket.priority == priority)

    q = q.order_by(SupportTicket.created_at.desc()).offset(skip).limit(limit)
    rows = (await session.execute(q)).scalars().all()
    return [SupportTicketOut(**await _enrich(t, session)) for t in rows]


# ── GET ONE ───────────────────────────────────────────────────────────────────

@router.get("/{ticket_id}", response_model=SupportTicketOut)
async def get_ticket(
    ticket_id : int,
    session   : AsyncSession = Depends(get_session),
    current   : dict         = Depends(get_current_user),
):
    ticket = await _get_ticket_or_404(ticket_id, session)
    if current["role"] != "superuser" and ticket.created_by_id != current["user_id"]:
        raise HTTPException(status_code=403, detail="Accès refusé")
    return SupportTicketOut(**await _enrich(ticket, session))


# ── UPDATE (owner, while open) ────────────────────────────────────────────────

@router.patch("/{ticket_id}", response_model=SupportTicketOut)
async def update_ticket(
    ticket_id : int,
    payload   : SupportTicketUpdate,
    session   : AsyncSession = Depends(get_session),
    current   : dict         = Depends(get_current_user),
):
    ticket = await _get_ticket_or_404(ticket_id, session)

    if current["role"] != "superuser":
        if ticket.created_by_id != current["user_id"]:
            raise HTTPException(status_code=403, detail="Accès refusé")
        if ticket.status != TicketStatus.ouvert:
            raise HTTPException(
                status_code=400,
                detail="Seuls les tickets ouverts peuvent être modifiés"
            )

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(ticket, field, value)

    ticket.updated_at = _utcnow()
    session.add(ticket)
    await session.commit()
    await session.refresh(ticket)
    return SupportTicketOut(**await _enrich(ticket, session))


# ── RESPOND (superuser only) ──────────────────────────────────────────────────

@router.post("/{ticket_id}/respond", response_model=SupportTicketOut)
async def respond_to_ticket(
    ticket_id : int,
    payload   : SupportTicketRespond,
    session   : AsyncSession = Depends(get_session),
    current   : dict         = Depends(require_min_role("superuser")),
    email_service: EmailService = Depends(get_email_service),
):
    ticket = await _get_ticket_or_404(ticket_id, session)

    ticket.response       = payload.response
    ticket.status         = payload.status
    ticket.responded_at   = _utcnow()
    ticket.updated_at     = _utcnow()
    ticket.assigned_to_id = current["user_id"]

    if payload.priority is not None:
        ticket.priority = payload.priority

    if payload.status in (TicketStatus.resolu, TicketStatus.ferme):
        ticket.closed_at = _utcnow()

    session.add(ticket)
    await session.commit()
    await session.refresh(ticket)

    if ticket.requester_email:
        try:
            await email_service.send_support_response(
                ticket.requester_email,
                ticket.requester_name or "utilisateur",
                ticket.title,
                ticket.response,
            )
        except EmailDeliveryError:
            logger.exception("Support response delivery failed for ticket_id=%s", ticket.id)

    return SupportTicketOut(**await _enrich(ticket, session))


# ── PATCH STATUS (superuser only) ─────────────────────────────────────────────

@router.patch("/{ticket_id}/status", response_model=SupportTicketOut)
async def patch_ticket_status(
    ticket_id : int,
    payload   : SupportTicketStatusPatch,
    session   : AsyncSession = Depends(get_session),
    current   : dict         = Depends(require_min_role("superuser")),
):
    ticket = await _get_ticket_or_404(ticket_id, session)

    ticket.status     = payload.status
    ticket.updated_at = _utcnow()

    if payload.status in (TicketStatus.resolu, TicketStatus.ferme):
        ticket.closed_at = _utcnow()
    else:
        ticket.closed_at = None

    session.add(ticket)
    await session.commit()
    await session.refresh(ticket)
    return SupportTicketOut(**await _enrich(ticket, session))


# ── DELETE (superuser only) ───────────────────────────────────────────────────

@router.delete("/{ticket_id}", status_code=204)
async def delete_ticket(
    ticket_id : int,
    session   : AsyncSession = Depends(get_session),
    current   : dict         = Depends(require_min_role("superuser")),
):
    ticket = await _get_ticket_or_404(ticket_id, session)
    await session.delete(ticket)
    await session.commit()

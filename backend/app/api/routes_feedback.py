from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.schemas import FeedbackCreate, FeedbackOut, FeedbackStatsOut
from app.core.dependencies import get_current_user, require_min_role
from app.db.engine import get_session
from app.models.models import Apiculteur, SupportFeedback, User

router = APIRouter(prefix="/feedback", tags=["feedback"])


def _role_value(role) -> Optional[str]:
    if role is None:
        return None
    return role.value if hasattr(role, "value") else str(role)


def _feedback_out(feedback: SupportFeedback, user: User, apiculteur: Optional[Apiculteur]) -> FeedbackOut:
    location = None
    if apiculteur:
        location = ", ".join(part for part in [apiculteur.region, apiculteur.city] if part) or apiculteur.address

    return FeedbackOut(
        id=feedback.id,
        user_id=feedback.user_id,
        user_email=user.email,
        user_role=_role_value(user.role),
        user_full_name=user.full_name,
        apiculteur_id=feedback.apiculteur_id,
        apiculteur_name=apiculteur.company_name if apiculteur else None,
        location=location,
        discussion_id=feedback.discussion_id,
        rating=feedback.rating,
        comment=feedback.comment,
        created_at=feedback.created_at,
    )


def _date_filters(stmt, date_from: Optional[datetime], date_to: Optional[datetime]):
    if date_from is not None:
        stmt = stmt.where(SupportFeedback.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(SupportFeedback.created_at <= date_to)
    return stmt


@router.post("", response_model=FeedbackOut, status_code=201)
async def create_feedback(
    payload: FeedbackCreate,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
):
    if current["role"] != "superuser" and payload.discussion_id not in (None, current["user_id"]):
        raise HTTPException(status_code=403, detail="Accès refusé à cette discussion")

    feedback = SupportFeedback(
        user_id=current["user_id"],
        apiculteur_id=current.get("apiculteur_id"),
        discussion_id=payload.discussion_id,
        rating=payload.rating,
        comment=payload.comment.strip() if payload.comment else None,
    )
    session.add(feedback)
    await session.commit()
    await session.refresh(feedback)

    user = (await session.execute(select(User).where(User.id == feedback.user_id))).scalars().first()
    apiculteur = None
    if feedback.apiculteur_id is not None:
        apiculteur = (await session.execute(
            select(Apiculteur).where(Apiculteur.id == feedback.apiculteur_id)
        )).scalars().first()

    return _feedback_out(feedback, user, apiculteur)


@router.get("", response_model=List[FeedbackOut])
async def list_feedback(
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(require_min_role("superuser")),
):
    stmt = (
        select(SupportFeedback, User, Apiculteur)
        .join(User, User.id == SupportFeedback.user_id)
        .outerjoin(Apiculteur, Apiculteur.id == SupportFeedback.apiculteur_id)
        .order_by(SupportFeedback.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    stmt = _date_filters(stmt, date_from, date_to)

    rows = (await session.execute(stmt)).all()
    return [_feedback_out(feedback, user, apiculteur) for feedback, user, apiculteur in rows]


@router.get("/stats", response_model=FeedbackStatsOut)
async def feedback_stats(
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(require_min_role("superuser")),
):
    stmt = (
        select(SupportFeedback, User, Apiculteur)
        .join(User, User.id == SupportFeedback.user_id)
        .outerjoin(Apiculteur, Apiculteur.id == SupportFeedback.apiculteur_id)
        .order_by(SupportFeedback.created_at.desc())
    )
    stmt = _date_filters(stmt, date_from, date_to)
    rows = (await session.execute(stmt)).all()

    total = len(rows)
    counts = {rating: 0 for rating in range(5)}
    for feedback, _user, _apiculteur in rows:
        counts[feedback.rating] = counts.get(feedback.rating, 0) + 1

    distribution = [
        {
            "rating": rating,
            "count": counts[rating],
            "percentage": round((counts[rating] / total) * 100) if total else 0,
        }
        for rating in range(5)
    ]

    satisfied = counts[3] + counts[4]
    dissatisfied = counts[0] + counts[1]
    comments = [
        _feedback_out(feedback, user, apiculteur)
        for feedback, user, apiculteur in rows
        if feedback.comment
    ][:30]

    return FeedbackStatsOut(
        total=total,
        satisfaction_rate=round((satisfied / total) * 100) if total else 0,
        dissatisfaction_rate=round((dissatisfied / total) * 100) if total else 0,
        distribution=distribution,
        comments=comments,
    )

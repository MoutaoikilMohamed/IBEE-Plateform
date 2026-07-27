# backend/app/api/routes_auth.py
from __future__ import annotations

import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, List
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from pydantic import BaseModel

from app.db.engine import get_session
from app.models.models import Picture, User, UserRole
from app.core.security import hash_password, verify_password, create_access_token
from app.core.dependencies import get_current_user, require_min_role, can_access_user
from app.core.settings import settings
from app.services.email_service import (
    EmailDeliveryError,
    EmailService,
    get_email_service,
)
from app.services.password_reset_service import PasswordResetService

router = APIRouter()
logger = logging.getLogger(__name__)

CREATABLE_ROLES: dict[str, set[str]] = {
    "superuser": {"superuser", "admin", "user", "technician", "supervisor"},
    "admin":     {"user"},
}


def _validate_user_scope(
    role: str | UserRole,
    apiculteur_id: Optional[int],
    is_pending: bool,
) -> None:
    role_value = role.value if isinstance(role, UserRole) else role
    if role_value == "superuser" and apiculteur_id is not None:
        raise HTTPException(
            status_code=422,
            detail="Un super administrateur ne peut pas appartenir à une entreprise",
        )
    if role_value != "superuser" and apiculteur_id is None and not is_pending:
        raise HTTPException(
            status_code=422,
            detail="Une entreprise est requise pour créer ce compte",
        )

UPLOAD_DIR = Path("uploads/users")
MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024
MIN_PROFILE_PHOTO_SIZE = 2 * 1024
ALLOWED_PROFILE_PHOTO_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# ── Schemas ───────────────────────────────────────────────────────────────────

class TokenOut(BaseModel):
    access_token  : str
    token_type    : str = "bearer"
    role          : str
    email         : str
    user_id       : int
    apiculteur_id : Optional[int]
    is_pending    : bool = False          # ← NEW: frontend redirects when True


class UserCreate(BaseModel):
    email         : str
    password      : str
    role          : str = "user"
    apiculteur_id : Optional[int] = None
    full_name     : Optional[str] = None
    phone         : Optional[str] = None
    location      : Optional[str] = None
    profile_picture_id : Optional[int] = None
    profile_photo_url  : Optional[str] = None


class UserUpdate(BaseModel):
    email         : Optional[str]  = None
    password      : Optional[str]  = None
    role          : Optional[str]  = None
    apiculteur_id : Optional[int]  = None
    full_name     : Optional[str]  = None
    phone         : Optional[str]  = None
    location      : Optional[str]  = None
    profile_picture_id : Optional[int] = None
    profile_photo_url  : Optional[str] = None
    is_pending    : Optional[bool] = None  # ← NEW: superuser sets False to approve


class UserOut(BaseModel):
    id            : int
    email         : str
    role          : str
    apiculteur_id : Optional[int]
    created_at    : datetime
    full_name     : Optional[str]
    phone         : Optional[str]
    location      : Optional[str]
    profile_picture_id : Optional[int] = None
    profile_photo_url  : Optional[str] = None
    is_pending    : bool = False           # ← NEW
    login_count   : int = 0
    last_login_at : Optional[datetime] = None

    class Config:
        from_attributes = True


class RegisterIn(BaseModel):
    """Public registration — creates a pending test account."""
    full_name    : str
    email        : str
    password     : str
    company_name : Optional[str] = None
    reason       : Optional[str] = None


class ForgotPasswordIn(BaseModel):
    email: str


class ResetPasswordIn(BaseModel):
    token        : str
    new_password : str


class PictureOut(BaseModel):
    id            : int
    filename      : str
    original_name : Optional[str]
    content_type  : Optional[str]
    size_bytes    : int
    public_url    : str
    created_at    : datetime

    class Config:
        from_attributes = True


# ── Helpers ───────────────────────────────────────────────────────────────────

def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ── Login ─────────────────────────────────────────────────────────────────────

@router.post("/login", response_model=TokenOut)
async def login(
    form    : OAuth2PasswordRequestForm = Depends(),
    session : AsyncSession              = Depends(get_session),
):
    result = await session.execute(select(User).where(User.email == form.username))
    user   = result.scalars().first()

    if not user or not verify_password(form.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email ou mot de passe incorrect",
        )

    user.login_count = (user.login_count or 0) + 1
    user.last_login_at = _utcnow()
    session.add(user)
    await session.commit()
    await session.refresh(user)

    token = create_access_token({
        "sub"          : user.email,
        "role"         : user.role.value,
        "user_id"      : user.id,
        "apiculteur_id": user.apiculteur_id,
        "is_pending"   : user.is_pending,
    })

    return TokenOut(
        access_token  = token,
        role          = user.role.value,
        email         = user.email,
        user_id       = user.id,
        apiculteur_id = user.apiculteur_id,
        is_pending    = user.is_pending,
    )


# ── Public registration (no auth required) ────────────────────────────────────

@router.post("/register", status_code=201)
async def register(
    payload : RegisterIn,
    session : AsyncSession = Depends(get_session),
):
    """
    Anyone can call this — creates a User with is_pending=True.
    The superuser sees it in the pending queue and approves it,
    optionally assigning an apiculteur_id.
    """
    # Duplicate check
    if (await session.execute(
        select(User).where(User.email == payload.email)
    )).scalars().first():
        raise HTTPException(status_code=400, detail="Email déjà utilisé")

    user = User(
        email           = payload.email,
        hashed_password = hash_password(payload.password),
        full_name       = payload.full_name,
        role            = UserRole.USER,
        apiculteur_id   = None,    # assigned when superuser approves
        is_pending      = True,
    )
    # Store optional metadata as a note in location field (or add dedicated columns)
    if payload.company_name or payload.reason:
        note_parts = []
        if payload.company_name:
            note_parts.append(f"Org: {payload.company_name}")
        if payload.reason:
            note_parts.append(f"Raison: {payload.reason}")
        user.location = " | ".join(note_parts)

    session.add(user)
    await session.commit()

    return {"message": "Compte créé. En attente d'approbation par un administrateur."}


# ── Forgot / reset password ───────────────────────────────────────────────────

@router.post("/forgot-password")
async def forgot_password(
    payload : ForgotPasswordIn,
    session : AsyncSession = Depends(get_session),
    email_service: EmailService = Depends(get_email_service),
):
    """Create a short-lived, one-time token without exposing account existence."""
    generic_response = {"message": "Si ce compte existe, un e-mail a été envoyé."}
    user = (await session.execute(
        select(User).where(func.lower(User.email) == payload.email.strip().lower())
    )).scalars().first()

    if not user:
        return generic_response

    reset_service = PasswordResetService(
        session,
        ttl_minutes=settings.password_reset_ttl_minutes,
        resend_cooldown_seconds=settings.password_reset_resend_cooldown_seconds,
    )
    token = await reset_service.issue_for(user)
    await session.commit()

    if token is not None:
        reset_link = f"{settings.frontend_url}/reset-password?token={token}"
        try:
            await email_service.send_password_reset(user.email, reset_link)
        except EmailDeliveryError:
            logger.exception("Password reset email delivery failed for user_id=%s", user.id)

    return generic_response


@router.post("/reset-password")
async def reset_password(
    payload : ResetPasswordIn,
    session : AsyncSession = Depends(get_session),
):
    if len(payload.new_password) < 8:
        raise HTTPException(status_code=422, detail="Le mot de passe doit avoir au moins 8 caractères")

    reset_service = PasswordResetService(
        session,
        ttl_minutes=settings.password_reset_ttl_minutes,
        resend_cooldown_seconds=settings.password_reset_resend_cooldown_seconds,
    )
    user = await reset_service.consume(payload.token, payload.new_password)
    if user is None:
        await session.rollback()
        raise HTTPException(status_code=400, detail="Lien invalide, expiré ou déjà utilisé")

    await session.commit()

    return {"message": "Mot de passe réinitialisé avec succès."}


# ── /me ───────────────────────────────────────────────────────────────────────

@router.get("/me", response_model=UserOut)
async def get_me(
    session : AsyncSession = Depends(get_session),
    current : dict         = Depends(get_current_user),
):
    user = (await session.execute(
        select(User).where(User.id == current["user_id"])
    )).scalars().first()
    return user


@router.post("/user-profile-pictures", response_model=PictureOut, status_code=201)
async def upload_user_profile_picture(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(require_min_role("admin")),
):
    suffix = ALLOWED_PROFILE_PHOTO_TYPES.get(file.content_type or "")
    if not suffix:
        raise HTTPException(status_code=422, detail="Format invalide. Utilisez JPG, PNG ou WebP.")

    content = await file.read()
    if len(content) < MIN_PROFILE_PHOTO_SIZE:
        raise HTTPException(status_code=422, detail="Image trop petite.")
    if len(content) > MAX_PROFILE_PHOTO_SIZE:
        raise HTTPException(status_code=413, detail="Image trop volumineuse. Taille maximale : 5MB.")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}{suffix}"
    storage_path = UPLOAD_DIR / filename
    storage_path.write_bytes(content)

    picture = Picture(
        filename=filename,
        original_name=file.filename,
        content_type=file.content_type,
        size_bytes=len(content),
        storage_path=str(storage_path),
        public_url=f"/uploads/users/{filename}",
        uploaded_by_id=current["user_id"],
    )
    session.add(picture)
    await session.commit()
    await session.refresh(picture)
    return picture


# ── Users list ────────────────────────────────────────────────────────────────

@router.get("/users", response_model=List[UserOut])
async def list_users(
    is_pending : Optional[bool] = Query(default=None),   # ← NEW filter
    session    : AsyncSession   = Depends(get_session),
    current    : dict           = Depends(require_min_role("admin")),
):
    if current["role"] == "superuser":
        stmt = select(User)
        if is_pending is not None:
            stmt = stmt.where(User.is_pending == is_pending)
    else:
        stmt = select(User).where(
            User.apiculteur_id == current["apiculteur_id"],
            User.is_pending    == False,               # admins never see pending
        )

    return (await session.execute(stmt)).scalars().all()


# ── Create user (admin/superuser) ─────────────────────────────────────────────

@router.post("/users", response_model=UserOut, status_code=201)
async def create_user(
    payload : UserCreate,
    session : AsyncSession = Depends(get_session),
    current : dict         = Depends(require_min_role("admin")),
):
    allowed = CREATABLE_ROLES.get(current["role"], set())
    if payload.role not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Votre rôle '{current['role']}' ne peut pas créer le rôle '{payload.role}'",
        )

    if current["role"] == "admin":
        payload.apiculteur_id = current["apiculteur_id"]

    _validate_user_scope(payload.role, payload.apiculteur_id, is_pending=False)

    if (await session.execute(
        select(User).where(User.email == payload.email)
    )).scalars().first():
        raise HTTPException(status_code=400, detail="Email déjà utilisé")

    user = User(
        email           = payload.email,
        hashed_password = hash_password(payload.password),
        role            = UserRole(payload.role),
        apiculteur_id   = payload.apiculteur_id,
        full_name       = payload.full_name,
        phone           = payload.phone,
        location        = payload.location,
        profile_picture_id = payload.profile_picture_id,
        profile_photo_url  = payload.profile_photo_url,
        is_pending      = False,    # admin-created accounts are always active
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


# ── Update user ───────────────────────────────────────────────────────────────

@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(
    user_id : int,
    payload : UserUpdate,
    session : AsyncSession = Depends(get_session),
    current : dict         = Depends(get_current_user),
):
    user = (await session.execute(
        select(User).where(User.id == user_id)
    )).scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")

    if not can_access_user(current, user):
        raise HTTPException(status_code=403, detail="Accès refusé")

    if current["user_id"] == user.id and payload.role is not None:
        raise HTTPException(status_code=403, detail="Vous ne pouvez pas changer votre propre rôle")

    if current["role"] == "admin":
        if payload.role is not None:
            raise HTTPException(status_code=403, detail="Un admin ne peut pas modifier les rôles")
        if payload.apiculteur_id is not None:
            raise HTTPException(status_code=403, detail="Un admin ne peut pas changer l'apiculteur")
        if payload.is_pending is not None:
            raise HTTPException(status_code=403, detail="Un admin ne peut pas approuver des comptes")

    if current["role"] == "user":
        if payload.role is not None or payload.apiculteur_id is not None or payload.is_pending is not None:
            raise HTTPException(status_code=403, detail="Accès refusé")

    provided_fields = payload.model_fields_set
    next_role = payload.role if payload.role is not None else user.role
    next_apiculteur_id = (
        payload.apiculteur_id
        if "apiculteur_id" in provided_fields
        else user.apiculteur_id
    )
    next_is_pending = (
        payload.is_pending
        if payload.is_pending is not None
        else user.is_pending
    )
    _validate_user_scope(next_role, next_apiculteur_id, next_is_pending)

    # Apply changes
    if payload.email         is not None: user.email           = payload.email
    if payload.password      is not None: user.hashed_password = hash_password(payload.password)
    if payload.role          is not None: user.role            = UserRole(payload.role)
    if "apiculteur_id" in provided_fields: user.apiculteur_id = payload.apiculteur_id
    if payload.full_name     is not None: user.full_name        = payload.full_name
    if payload.phone         is not None: user.phone            = payload.phone
    if payload.location      is not None: user.location         = payload.location
    if "profile_picture_id" in provided_fields:
        user.profile_picture_id = payload.profile_picture_id
    if "profile_photo_url" in provided_fields:
        user.profile_photo_url = payload.profile_photo_url

    # ── Approval: superuser sets is_pending=False + assigns apiculteur ────
    if payload.is_pending is False and current["role"] == "superuser":
        if payload.apiculteur_id is None and user.apiculteur_id is None:
            raise HTTPException(
                status_code=422,
                detail="Vous devez assigner une coopérative lors de l'approbation",
            )
        user.is_pending = False

    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


# ── Delete user ───────────────────────────────────────────────────────────────

@router.delete("/users/{user_id}", status_code=204)
async def delete_user(
    user_id : int,
    session : AsyncSession = Depends(get_session),
    current : dict         = Depends(require_min_role("admin")),
):
    user = (await session.execute(
        select(User).where(User.id == user_id)
    )).scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable")

    if not can_access_user(current, user):
        raise HTTPException(status_code=403, detail="Accès refusé")

    if current["role"] == "admin" and user.role != UserRole.USER:
        raise HTTPException(
            status_code=403,
            detail="Un admin ne peut supprimer que des utilisateurs simples",
        )

    await session.delete(user)
    await session.commit()

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select

from app.db.engine         import get_session
from app.models.models     import HiveThreshold, Hive, ThresholdProfile, ThresholdProfileGovernance
from app.core.dependencies import get_current_user
from app.core.thresholds   import GLOBAL_DEFAULTS
from app.biological_state.reclassification import reclassify_latest_biological_measurements

router = APIRouter()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ── Schemas ───────────────────────────────────────────────────────────────────

class ThresholdProfileIn(BaseModel):
    name           : str
    temp_normal_max: Optional[float] = None
    temp_warning_max: Optional[float] = None
    temp_degraded_max: Optional[float] = None
    hum_normal_max : Optional[float] = None
    hum_warning_max: Optional[float] = None
    hum_degraded_max: Optional[float] = None
    battery_normal_min: Optional[float] = None
    battery_warning_min: Optional[float] = None
    battery_degraded_min: Optional[float] = None
    sound_normal_max: Optional[float] = None
    sound_warning_max: Optional[float] = None
    sound_degraded_max: Optional[float] = None
    weight_normal_max: Optional[float] = None
    weight_warning_max: Optional[float] = None
    weight_degraded_max: Optional[float] = None
    # Legacy aliases are accepted while old clients are being migrated.
    temp_attention : Optional[float] = None
    temp_urgente   : Optional[float] = None
    hum_attention  : Optional[float] = None
    hum_urgente    : Optional[float] = None
    battery_v      : Optional[float] = None
    sound_level    : Optional[int]   = None
    weight_drop_kg : Optional[float] = None


class ThresholdProfileOut(BaseModel):
    id             : int
    apiculteur_id  : int
    name           : str
    temp_normal_max: Optional[float]
    temp_warning_max: Optional[float]
    temp_degraded_max: Optional[float]
    hum_normal_max : Optional[float]
    hum_warning_max: Optional[float]
    hum_degraded_max: Optional[float]
    battery_normal_min: Optional[float]
    battery_warning_min: Optional[float]
    battery_degraded_min: Optional[float]
    sound_normal_max: Optional[float]
    sound_warning_max: Optional[float]
    sound_degraded_max: Optional[float]
    weight_normal_max: Optional[float]
    weight_warning_max: Optional[float]
    weight_degraded_max: Optional[float]
    temp_attention : Optional[float]
    temp_urgente   : Optional[float]
    hum_attention  : Optional[float]
    hum_urgente    : Optional[float]
    battery_v      : Optional[float]
    sound_level    : Optional[int]
    weight_drop_kg : Optional[float]
    created_at     : datetime
    updated_at     : datetime
    version        : str = "1.0.0"
    description    : Optional[str] = None
    is_active      : bool = False
    assigned_hive_count : int = 0

    model_config = {"from_attributes": True}


class AssignBody(BaseModel):
    hive_ids : list[int]


class GovernanceBody(BaseModel):
    version: Optional[str] = None
    description: Optional[str] = None


# ── Helpers ───────────────────────────────────────────────────────────────────

async def _get_profile_or_404(profile_id: int, session: AsyncSession) -> ThresholdProfile:
    p = await session.get(ThresholdProfile, profile_id)
    if not p:
        raise HTTPException(404, "Profil introuvable")
    return p


async def _get_hive_or_404(hive_id: int, session: AsyncSession) -> Hive:
    hive = (await session.execute(
        select(Hive).where(Hive.id == hive_id, Hive.deleted_at.is_(None))
    )).scalars().first()
    if not hive:
        raise HTTPException(404, f"Ruche {hive_id} introuvable")
    return hive


def _check_apiculteur_access(current: dict, apiculteur_id: int) -> None:
    """Admin can only touch profiles of their own apiculteur."""
    if str(current.get("role", "")).lower() == "superuser":
        return
    if current.get("apiculteur_id") != apiculteur_id:
        raise HTTPException(403, "Accès refusé")


def _require_profile_manager(current: dict) -> None:
    if str(current.get("role", "")).lower() not in {
        "supervisor", "admin", "superuser",
    }:
        raise HTTPException(403, "Rôle superviseur requis")


async def _get_governance(
    profile_id: int,
    session: AsyncSession,
    *,
    create: bool = False,
) -> Optional[ThresholdProfileGovernance]:
    row = (await session.execute(
        select(ThresholdProfileGovernance).where(
            ThresholdProfileGovernance.profile_id == profile_id,
        )
    )).scalars().first()
    if row is None and create:
        row = ThresholdProfileGovernance(profile_id=profile_id)
        session.add(row)
        await session.flush()
    return row


async def _serialize_profiles(
    profiles: list[ThresholdProfile],
    session: AsyncSession,
) -> list[dict]:
    if not profiles:
        return []

    profile_ids = [profile.id for profile in profiles if profile.id is not None]
    governance_rows = (await session.execute(
        select(ThresholdProfileGovernance).where(
            ThresholdProfileGovernance.profile_id.in_(profile_ids),
        )
    )).scalars().all()
    governance_by_profile = {row.profile_id: row for row in governance_rows}

    counts = (await session.execute(
        select(Hive.threshold_profile_id, func.count(Hive.id))
        .where(Hive.threshold_profile_id.in_(profile_ids))
        .group_by(Hive.threshold_profile_id)
    )).all()
    count_by_profile = {profile_id: count for profile_id, count in counts}

    result = []
    for profile in profiles:
        governance = governance_by_profile.get(profile.id)
        row = profile.model_dump()
        row.update({
            "version": governance.version if governance else "1.0.0",
            "description": governance.description if governance else None,
            "is_active": governance.is_active if governance else False,
            "assigned_hive_count": count_by_profile.get(profile.id, 0),
        })
        result.append(row)
    return result


def _profile_values(profile: ThresholdProfile) -> dict:
    return {
        key: value
        for key, value in {
            "temp_normal_max": profile.temp_normal_max,
            "temp_warning_max": profile.temp_warning_max,
            "temp_degraded_max": profile.temp_degraded_max,
            "hum_normal_max": profile.hum_normal_max,
            "hum_warning_max": profile.hum_warning_max,
            "hum_degraded_max": profile.hum_degraded_max,
            "battery_normal_min": profile.battery_normal_min,
            "battery_warning_min": profile.battery_warning_min,
            "battery_degraded_min": profile.battery_degraded_min,
            "sound_normal_max": profile.sound_normal_max,
            "sound_warning_max": profile.sound_warning_max,
            "sound_degraded_max": profile.sound_degraded_max,
            "weight_normal_max": profile.weight_normal_max,
            "weight_warning_max": profile.weight_warning_max,
            "weight_degraded_max": profile.weight_degraded_max,
            "temp_attention": profile.temp_attention,
            "temp_urgente": profile.temp_urgente,
            "hum_attention": profile.hum_attention,
            "hum_urgente": profile.hum_urgente,
            "battery_v": profile.battery_v,
            "sound_level": profile.sound_level,
            "weight_drop_kg": profile.weight_drop_kg,
        }.items()
        if value is not None
    }


def _validate_profile_ranges(profile: ThresholdProfile | ThresholdProfileIn) -> None:
    """Reject impossible bands instead of silently creating ambiguous rules."""
    high_bands = (
        ("temp_normal_max", "temp_warning_max", "temp_degraded_max", "temperature"),
        ("hum_normal_max", "hum_warning_max", "hum_degraded_max", "humidite"),
        ("sound_normal_max", "sound_warning_max", "sound_degraded_max", "niveau sonore"),
        ("weight_normal_max", "weight_warning_max", "weight_degraded_max", "perte de poids"),
    )
    for normal_key, warning_key, degraded_key, label in high_bands:
        values = [getattr(profile, key, None) for key in (normal_key, warning_key, degraded_key)]
        if all(value is not None for value in values) and not values[0] <= values[1] <= values[2]:
            raise HTTPException(422, f"Plages {label} invalides : NORMAL <= WARNING <= DEGRADED")

    battery = [
        getattr(profile, "battery_normal_min", None),
        getattr(profile, "battery_warning_min", None),
        getattr(profile, "battery_degraded_min", None),
    ]
    if all(value is not None for value in battery) and not battery[0] >= battery[1] >= battery[2]:
        raise HTTPException(422, "Plages batterie invalides : NORMAL >= WARNING >= DEGRADED")


async def _apply_profile(
    profile: ThresholdProfile,
    hive_ids: list[int],
    session: AsyncSession,
    user_id: int,
) -> int:
    assigned = 0
    profile_values = _profile_values(profile)
    for hive_id in hive_ids:
        hive = await _get_hive_or_404(hive_id, session)
        row = (await session.execute(
            select(HiveThreshold).where(HiveThreshold.hive_id == hive_id),
        )).scalars().first()
        if row is None:
            row = HiveThreshold(
                hive_id=hive_id,
                temp_normal_max=GLOBAL_DEFAULTS.temp_normal_max,
                temp_warning_max=GLOBAL_DEFAULTS.temp_warning_max,
                temp_degraded_max=GLOBAL_DEFAULTS.temp_degraded_max,
                hum_normal_max=GLOBAL_DEFAULTS.hum_normal_max,
                hum_warning_max=GLOBAL_DEFAULTS.hum_warning_max,
                hum_degraded_max=GLOBAL_DEFAULTS.hum_degraded_max,
                battery_normal_min=GLOBAL_DEFAULTS.battery_normal_min,
                battery_warning_min=GLOBAL_DEFAULTS.battery_warning_min,
                battery_degraded_min=GLOBAL_DEFAULTS.battery_degraded_min,
                sound_normal_max=GLOBAL_DEFAULTS.sound_normal_max,
                sound_warning_max=GLOBAL_DEFAULTS.sound_warning_max,
                sound_degraded_max=GLOBAL_DEFAULTS.sound_degraded_max,
                weight_normal_max=GLOBAL_DEFAULTS.weight_normal_max,
                weight_warning_max=GLOBAL_DEFAULTS.weight_warning_max,
                weight_degraded_max=GLOBAL_DEFAULTS.weight_degraded_max,
                temp_attention=GLOBAL_DEFAULTS.temp_attention,
                temp_urgente=GLOBAL_DEFAULTS.temp_urgente,
                hum_attention=GLOBAL_DEFAULTS.hum_attention,
                hum_urgente=GLOBAL_DEFAULTS.hum_urgente,
                battery_v=GLOBAL_DEFAULTS.battery_v,
                sound_level=GLOBAL_DEFAULTS.sound_level,
                weight_drop_kg=GLOBAL_DEFAULTS.weight_drop_kg,
            )
        for field, value in profile_values.items():
            setattr(row, field, value)
        row.updated_at = _utcnow()
        row.updated_by_id = user_id
        hive.threshold_profile_id = profile.id
        session.add(row)
        session.add(hive)
        assigned += 1
    return assigned


async def _detach_profile(profile_id: int, session: AsyncSession) -> list[int]:
    hives = (await session.execute(
        select(Hive).where(Hive.threshold_profile_id == profile_id),
    )).scalars().all()
    for hive in hives:
        row = (await session.execute(
            select(HiveThreshold).where(HiveThreshold.hive_id == hive.id),
        )).scalars().first()
        if row:
            await session.delete(row)
        hive.threshold_profile_id = None
        session.add(hive)
    return [hive.id for hive in hives if hive.id is not None]


# ── CRUD ──────────────────────────────────────────────────────────────────────

@router.get(
    "/apiculteurs/{apiculteur_id}/threshold-profiles",
    response_model=list[ThresholdProfileOut],
)
async def list_profiles(
    apiculteur_id : int,
    session       : AsyncSession = Depends(get_session),
    current       : dict         = Depends(get_current_user),
):
    _check_apiculteur_access(current, apiculteur_id)
    rows = (await session.execute(
        select(ThresholdProfile)
        .where(ThresholdProfile.apiculteur_id == apiculteur_id)
        .order_by(ThresholdProfile.created_at)
    )).scalars().all()
    return await _serialize_profiles(rows, session)


@router.post(
    "/apiculteurs/{apiculteur_id}/threshold-profiles",
    response_model=ThresholdProfileOut,
    status_code=201,
)
async def create_profile(
    apiculteur_id : int,
    body          : ThresholdProfileIn,
    session       : AsyncSession = Depends(get_session),
    current       : dict         = Depends(get_current_user),
):
    _require_profile_manager(current)
    _check_apiculteur_access(current, apiculteur_id)
    profile = ThresholdProfile(apiculteur_id=apiculteur_id, **body.model_dump())
    _validate_profile_ranges(profile)
    session.add(profile)
    await session.flush()
    await _get_governance(profile.id, session, create=True)
    await session.commit()
    await session.refresh(profile)
    return (await _serialize_profiles([profile], session))[0]


@router.put(
    "/threshold-profiles/{profile_id}",
    response_model=ThresholdProfileOut,
)
async def update_profile(
    profile_id : int,
    body       : ThresholdProfileIn,
    session    : AsyncSession = Depends(get_session),
    current    : dict         = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)

    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    _validate_profile_ranges(profile)
    profile.updated_at = _utcnow()
    session.add(profile)
    governance = await _get_governance(profile.id, session, create=True)
    version_parts = governance.version.split(".")
    if len(version_parts) == 3 and all(part.isdigit() for part in version_parts):
        governance.version = f"{version_parts[0]}.{version_parts[1]}.{int(version_parts[2]) + 1}"
    governance.updated_at = _utcnow()
    session.add(governance)
    await session.commit()
    await session.refresh(profile)
    return (await _serialize_profiles([profile], session))[0]


@router.delete("/threshold-profiles/{profile_id}", status_code=204)
async def delete_profile(
    profile_id : int,
    session    : AsyncSession = Depends(get_session),
    current    : dict         = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)

    await _detach_profile(profile_id, session)
    governance = await _get_governance(profile_id, session)
    if governance:
        await session.delete(governance)
    await session.delete(profile)
    await session.commit()


# ── Assignment ────────────────────────────────────────────────────────────────

@router.post("/threshold-profiles/{profile_id}/assign")
async def assign_profile(
    profile_id : int,
    body       : AssignBody,
    session    : AsyncSession = Depends(get_session),
    current    : dict         = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)
    assigned = await _apply_profile(profile, body.hive_ids, session, current["user_id"])
    await session.flush()
    reclassified_hives = await reclassify_latest_biological_measurements(session, body.hive_ids)
    await session.commit()
    return {
        "assigned": assigned,
        "hive_ids": body.hive_ids,
        "reclassified_hives": reclassified_hives,
    }


@router.delete("/threshold-profiles/{profile_id}/assign")
async def unassign_profile(
    profile_id : int,
    body       : AssignBody,
    session    : AsyncSession = Depends(get_session),
    current    : dict         = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)

    removed_hive_ids: list[int] = []
    for hive_id in body.hive_ids:
        hive = await _get_hive_or_404(hive_id, session)
        if hive.threshold_profile_id != profile_id:
            continue  # a different profile owns this hive — skip

        row = (await session.execute(
            select(HiveThreshold).where(HiveThreshold.hive_id == hive_id)
        )).scalars().first()
        if row:
            await session.delete(row)

        hive.threshold_profile_id = None
        session.add(hive)
        removed_hive_ids.append(hive_id)

    await session.flush()
    reclassified_hives = await reclassify_latest_biological_measurements(session, removed_hive_ids)
    await session.commit()
    return {
        "removed": len(removed_hive_ids),
        "hive_ids": removed_hive_ids,
        "reclassified_hives": reclassified_hives,
    }


@router.put(
    "/threshold-profiles/{profile_id}/governance",
    response_model=ThresholdProfileOut,
)
async def update_governance(
    profile_id: int,
    body: GovernanceBody,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)
    governance = await _get_governance(profile_id, session, create=True)
    if body.version is not None:
        governance.version = body.version.strip() or governance.version
    if body.description is not None:
        governance.description = body.description.strip() or None
    governance.updated_at = _utcnow()
    session.add(governance)
    await session.commit()
    return (await _serialize_profiles([profile], session))[0]


@router.post("/threshold-profiles/{profile_id}/activate")
async def activate_profile(
    profile_id: int,
    body: AssignBody,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)
    if not body.hive_ids:
        raise HTTPException(422, "Sélectionnez au moins une ruche")

    profiles = (await session.execute(
        select(ThresholdProfile).where(
            ThresholdProfile.apiculteur_id == profile.apiculteur_id,
        )
    )).scalars().all()
    profile_ids = [item.id for item in profiles if item.id is not None]
    active_rows = (await session.execute(
        select(ThresholdProfileGovernance).where(
            ThresholdProfileGovernance.profile_id.in_(profile_ids),
            ThresholdProfileGovernance.is_active.is_(True),
        )
    )).scalars().all()
    for row in active_rows:
        row.is_active = False
        row.updated_at = _utcnow()
        session.add(row)

    governance = await _get_governance(profile_id, session, create=True)
    governance.is_active = True
    governance.activated_at = _utcnow()
    governance.updated_at = _utcnow()
    session.add(governance)
    assigned = await _apply_profile(profile, body.hive_ids, session, current["user_id"])
    await session.flush()
    reclassified_hives = await reclassify_latest_biological_measurements(session, body.hive_ids)
    await session.commit()
    return {
        "activated": True,
        "assigned": assigned,
        "hive_ids": body.hive_ids,
        "reclassified_hives": reclassified_hives,
    }


@router.post("/threshold-profiles/{profile_id}/deactivate")
async def deactivate_profile(
    profile_id: int,
    session: AsyncSession = Depends(get_session),
    current: dict = Depends(get_current_user),
):
    _require_profile_manager(current)
    profile = await _get_profile_or_404(profile_id, session)
    _check_apiculteur_access(current, profile.apiculteur_id)
    governance = await _get_governance(profile_id, session, create=True)
    governance.is_active = False
    governance.updated_at = _utcnow()
    session.add(governance)
    removed_hive_ids = await _detach_profile(profile_id, session)
    await session.flush()
    reclassified_hives = await reclassify_latest_biological_measurements(session, removed_hive_ids)
    await session.commit()
    return {
        "deactivated": True,
        "removed": len(removed_hive_ids),
        "hive_ids": removed_hive_ids,
        "reclassified_hives": reclassified_hives,
    }

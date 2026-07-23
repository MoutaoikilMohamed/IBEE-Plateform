"""Shared authorization dependency for the operational technician API."""

from fastapi import Depends, HTTPException

from app.core.dependencies import get_current_user


def require_technician_access(current: dict = Depends(get_current_user)) -> dict:
    if current.get("is_pending") or current.get("role") not in {"technician", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Acces technicien requis")
    return current

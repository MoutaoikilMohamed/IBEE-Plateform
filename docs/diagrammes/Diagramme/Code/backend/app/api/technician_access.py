"""Authorization dependencies for the operational workspaces."""

from fastapi import Depends, HTTPException

from app.core.dependencies import get_current_user


def require_supervisor_access(current: dict = Depends(get_current_user)) -> dict:
    if current.get("is_pending") or current.get("role") not in {"supervisor", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Acces superviseur requis")
    return current


def require_technician_access(current: dict = Depends(get_current_user)) -> dict:
    if current.get("is_pending") or current.get("role") not in {"technician", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Acces technicien requis")
    return current


def require_intervention_access(current: dict = Depends(get_current_user)) -> dict:
    """Allow the two human actors involved in an intervention conversation."""
    if current.get("is_pending") or current.get("role") not in {"technician", "supervisor", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Acces intervention requis")
    return current

"""Authorization dependency for supervisor operational workspaces."""

from fastapi import Depends, HTTPException

from app.core.dependencies import get_current_user


def require_supervisor_access(current: dict = Depends(get_current_user)) -> dict:
    if current.get("is_pending") or current.get("role") not in {"supervisor", "admin", "superuser"}:
        raise HTTPException(status_code=403, detail="Acces superviseur requis")
    return current

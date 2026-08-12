from __future__ import annotations

import pytest
from fastapi import HTTPException

from app.api.routes_auth import _validate_user_scope
from app.models.models import User, UserRole


def test_active_user_can_be_constructed_with_an_apiculteur() -> None:
    user = User(
        email="user@example.com",
        hashed_password="hashed",
        role=UserRole.USER,
        apiculteur_id=2,
        is_pending=False,
    )

    assert user.apiculteur_id == 2
    assert user.role is UserRole.USER


def test_active_user_requires_an_apiculteur() -> None:
    with pytest.raises(HTTPException) as exc_info:
        _validate_user_scope(UserRole.USER, None, is_pending=False)

    assert exc_info.value.status_code == 422


def test_superuser_cannot_belong_to_an_apiculteur() -> None:
    with pytest.raises(HTTPException) as exc_info:
        _validate_user_scope(UserRole.SUPERUSER, 2, is_pending=False)

    assert exc_info.value.status_code == 422


def test_pending_user_can_wait_for_an_apiculteur_assignment() -> None:
    _validate_user_scope(UserRole.USER, None, is_pending=True)

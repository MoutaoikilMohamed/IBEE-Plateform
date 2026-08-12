from datetime import datetime, timedelta, timezone

from app.services.password_reset_service import hash_reset_token, is_expired


def test_hash_reset_token_is_stable_and_does_not_expose_raw_token() -> None:
    raw_token = "private-reset-token"

    first = hash_reset_token(raw_token)
    second = hash_reset_token(raw_token)

    assert first == second
    assert first != raw_token
    assert len(first) == 64


def test_reset_token_expiration_accepts_aware_datetimes() -> None:
    now = datetime(2026, 7, 15, 10, 0, tzinfo=timezone.utc)

    assert not is_expired(now + timedelta(seconds=1), now)
    assert is_expired(now, now)
    assert is_expired(now - timedelta(seconds=1), now)


def test_reset_token_expiration_normalizes_sqlite_naive_datetime() -> None:
    now = datetime(2026, 7, 15, 10, 0, tzinfo=timezone.utc)
    naive_expiration = datetime(2026, 7, 15, 9, 59)

    assert is_expired(naive_expiration, now)

from __future__ import annotations

import os
from urllib.parse import urlparse, urlunparse, quote
from pydantic import BaseModel


def _fix_db_url(url: str) -> str:
    if not url:
        return url
    normalised = url
    if normalised.startswith("postgres://"):
        normalised = "postgresql" + normalised[len("postgres"):]
    parsed = urlparse(normalised)
    password = parsed.password or ""
    encoded_password = quote(password, safe="")
    username = parsed.username or ""
    host     = parsed.hostname or ""
    port     = f":{parsed.port}" if parsed.port else ""
    netloc   = f"{username}:{encoded_password}@{host}{port}"
    return urlunparse((
        "postgresql+psycopg",
        netloc,
        parsed.path,
        parsed.params,
        parsed.query,
        parsed.fragment,
    ))


class Settings(BaseModel):
    env: str = os.getenv("ENV", "local")

    database_url: str = _fix_db_url(
        os.getenv(
            "DATABASE_URL",
            "postgresql+psycopg://ibee:ibee@localhost:5432/ibee",
        )
    )

    secret_key: str = os.getenv("SECRET_KEY", "change-me-in-production")

    frontend_url: str = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    password_reset_ttl_minutes: int = int(
        os.getenv("PASSWORD_RESET_TTL_MINUTES", "30")
    )
    password_reset_resend_cooldown_seconds: int = int(
        os.getenv("PASSWORD_RESET_RESEND_COOLDOWN_SECONDS", "60")
    )
    support_contact_cooldown_seconds: int = int(
        os.getenv("SUPPORT_CONTACT_COOLDOWN_SECONDS", "60")
    )

    email_delivery_mode: str = os.getenv("EMAIL_DELIVERY_MODE", "console")
    email_from: str = os.getenv("EMAIL_FROM", "I-BEE <no-reply@ibee.local>")
    smtp_host: str = os.getenv("SMTP_HOST", "localhost")
    smtp_port: int = int(os.getenv("SMTP_PORT", "1025"))
    smtp_username: str = os.getenv("SMTP_USERNAME", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", "")
    smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "false").lower() == "true"

    # Explicit origins list (comma-separated in env var)
    allowed_origins: list[str] = [
        o.strip()
        for o in os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173",
        ).split(",")
        if o.strip()
    ]

    # Set to "true" in Railway to also allow ALL *.vercel.app preview URLs
    allow_vercel_previews: bool = (
        os.getenv("ALLOW_VERCEL_PREVIEWS", "false").lower() == "true"
    )

    sse_poll_interval: float = float(os.getenv("SSE_POLL_INTERVAL", "2.0"))

    twin_monitor_enabled: bool = (
        os.getenv("TWIN_MONITOR_ENABLED", "true").lower() == "true"
    )
    twin_monitor_interval_seconds: float = float(
        os.getenv("TWIN_MONITOR_INTERVAL_SECONDS", "60")
    )
    twin_delayed_after_seconds: float = float(
        os.getenv("TWIN_DELAYED_AFTER_SECONDS", "900")
    )
    twin_offline_after_seconds: float = float(
        os.getenv("TWIN_OFFLINE_AFTER_SECONDS", "3600")
    )

    # Optional assistive analysis.  The key is intentionally read only from the
    # runtime environment and must never be committed with the application.
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")
    groq_model: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")

    kafka_brokers: list[str] = [
        b.strip()
        for b in os.getenv(
            "KAFKA_BROKERS",
            "broker.agri40.ma:19092,broker.agri40.ma:29092,broker.agri40.ma:39092",
        ).split(",")
        if b.strip()
    ]
    kafka_topic:   str  = os.getenv("KAFKA_TOPIC",   "chirpstack.events")
    kafka_enabled: bool = os.getenv("KAFKA_ENABLED", "true").lower() == "true"

    biological_fallback_device_eui: str = os.getenv(
        "BIOLOGICAL_FALLBACK_DEVICE_EUI",
        "70b3d57ed0064a12",
    ).lower()
    biological_operational_projection_enabled: bool = (
        os.getenv("BIOLOGICAL_OPERATIONAL_PROJECTION_ENABLED", "false").lower()
        == "true"
    )

settings = Settings()

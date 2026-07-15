from __future__ import annotations
from app.api import routes_auth, routes_messages # <-- Vérifiez cet import

import asyncio
import logging
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes_alert_stats        import router as alert_stats_router
from app.api.routes_apiculteurs        import router as apiculteurs_router
from app.api.routes_auth               import router as auth_router
from app.api.routes_health             import router as health_router
from app.api.routes_feedback           import router as feedback_router
from app.api.routes_hives              import router as hives_router
from app.api.routes_notifications      import router as notifications_router
from app.api.routes_support            import router as support_router
from app.api.routes_threshold_profiles import router as threshold_profiles_router
from app.api.routes_webhooks           import router as webhooks_router
from app.api.routes_technician         import router as technician_router
from app.core.settings                 import settings
from app.db.engine                     import AsyncSessionLocal, create_db_and_tables
from app.ai.predict                    import warm_up
from app.services.ruleset_service      import initialize_active_ruleset
from app.services.sensor_silence_monitor import SensorSilenceMonitor
from app.services.twin_recency_policy import TwinRecencyPolicy

logger = logging.getLogger(__name__)


def _recency_policy() -> TwinRecencyPolicy:
    return TwinRecencyPolicy(
        delayed_after_seconds=settings.twin_delayed_after_seconds,
        offline_after_seconds=settings.twin_offline_after_seconds,
    )


async def _run_twin_monitor_forever() -> None:
    policy = _recency_policy()
    while True:
        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    outcome = await SensorSilenceMonitor(session, policy).run_once()
            logger.debug(
                "Twin monitor checked=%s twins_changed=%s metrics_changed=%s",
                outcome.twins_checked,
                outcome.twins_changed,
                outcome.metrics_changed,
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Twin recency monitor failed")
        await asyncio.sleep(settings.twin_monitor_interval_seconds)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ───────────────────────────────────────────────────────────────
    await create_db_and_tables()
    async with AsyncSessionLocal() as session:
        async with session.begin():
            await initialize_active_ruleset(session)
    warm_up()

    # ── Kafka consumer (primary ingestion path) ───────────────────────────────
    # Guarded by KAFKA_ENABLED so local dev without a Kafka stack still works.
    # The HTTP webhook route stays active regardless as a fallback.
    kafka_task = None
    if settings.kafka_enabled:
        from app.kafka.consumer import start_kafka_consumer
        kafka_task = asyncio.create_task(start_kafka_consumer())
        logger.info("Kafka consumer task created (brokers=%s, topic=%s)",
                    settings.kafka_brokers, settings.kafka_topic)
    else:
        logger.info("Kafka disabled (KAFKA_ENABLED=false) — webhook-only mode.")

    twin_monitor_task = None
    if settings.twin_monitor_enabled:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                await SensorSilenceMonitor(session, _recency_policy()).run_once()
        twin_monitor_task = asyncio.create_task(_run_twin_monitor_forever())
        logger.info(
            "Twin recency monitor started (interval=%ss, delayed=%ss, offline=%ss)",
            settings.twin_monitor_interval_seconds,
            settings.twin_delayed_after_seconds,
            settings.twin_offline_after_seconds,
        )

    yield

    # ── Shutdown ──────────────────────────────────────────────────────────────
    if kafka_task is not None:
        kafka_task.cancel()
        try:
            await kafka_task
        except asyncio.CancelledError:
            pass
        logger.info("Kafka consumer stopped.")
    if twin_monitor_task is not None:
        twin_monitor_task.cancel()
        try:
            await twin_monitor_task
        except asyncio.CancelledError:
            pass
        logger.info("Twin recency monitor stopped.")


app = FastAPI(
    title       = "IBEE Backend",
    description = "Connected hive monitoring — LoRaWAN IoT backend",
    version     = "0.2.0",
    lifespan    = lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────────────────
# allow_origins=["*"] works fine with JWT (Authorization header).
# credentials=False is required when allow_origins=["*"].
app.add_middleware(
    CORSMiddleware,
    allow_origins     = ["*"],
    allow_credentials = False,
    allow_methods     = ["*"],
    allow_headers     = ["*"],
)

uploads_dir = Path("uploads")
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

app.include_router(health_router)
app.include_router(webhooks_router,             prefix="/webhooks",   tags=["webhooks"])
app.include_router(hives_router,                prefix="/api",        tags=["api"])
app.include_router(auth_router,                 prefix="/auth",       tags=["auth"])
app.include_router(notifications_router,        prefix="/api",        tags=["notifications"])
app.include_router(alert_stats_router,          prefix="/api",        tags=["alert-stats"])
app.include_router(apiculteurs_router,          prefix="/api",        tags=["apiculteurs"])
app.include_router(support_router,              prefix="/api",        tags=["support"])
app.include_router(feedback_router,             prefix="/api",        tags=["feedback"])
app.include_router(threshold_profiles_router,   prefix="/api")
app.include_router(technician_router,           prefix="/api/technician", tags=["technician"])
app.include_router(routes_messages.router, prefix="/api") # <-- Vérifiez cette ligne


@app.get("/", tags=["root"])
async def root() -> dict:
    return {"name": app.title, "version": app.version, "env": settings.env}

from __future__ import annotations
from app.api import routes_auth, routes_messages # <-- Vérifiez cet import

import asyncio
import logging
import sys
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
from app.api.routes_biological_insights import router as biological_insights_router
from app.api.routes_notifications      import router as notifications_router
from app.api.routes_support            import router as support_router
from app.api.routes_threshold_profiles import router as threshold_profiles_router
from app.api.routes_webhooks           import router as webhooks_router
from app.api.routes_observability      import router as observability_router
from app.api.routes_operational_technician import (
    router as operational_technician_router,
    farmer_router as apiculteur_operational_twin_router,
)
from app.api.routes_simulations         import router as simulations_router
from app.api.routes_technician_interventions import router as technician_interventions_router
from app.api.routes_incident_coordination import (
    supervisor_router as incident_coordination_supervisor_router,
    farmer_router as incident_coordination_farmer_router,
)
from app.api.routes_coordination_communications import router as coordination_communications_router
from app.core.settings                 import settings
from app.db.engine                     import AsyncSessionLocal, create_db_and_tables
from app.ai.predict                    import warm_up
from app.api.routes_hive_context_messages import (
    router as hive_context_messages_router,
)
logger = logging.getLogger(__name__)

# psycopg's async driver requires a selector-based loop on Windows.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ── Startup ───────────────────────────────────────────────────────────────
    await create_db_and_tables()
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

    yield

    # ── Shutdown ──────────────────────────────────────────────────────────────
    if kafka_task is not None:
        kafka_task.cancel()
        try:
            await kafka_task
        except asyncio.CancelledError:
            pass
        logger.info("Kafka consumer stopped.")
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
app.include_router(observability_router, tags=["observability"])
app.include_router(webhooks_router,             prefix="/webhooks",   tags=["webhooks"])
app.include_router(hives_router,                prefix="/api",        tags=["api"])
app.include_router(biological_insights_router,  prefix="/api",        tags=["biological-insights"])
app.include_router(auth_router,                 prefix="/auth",       tags=["auth"])
app.include_router(notifications_router,        prefix="/api",        tags=["notifications"])
app.include_router(alert_stats_router,          prefix="/api",        tags=["alert-stats"])
app.include_router(apiculteurs_router,          prefix="/api",        tags=["apiculteurs"])
app.include_router(support_router,              prefix="/api",        tags=["support"])
app.include_router(feedback_router,             prefix="/api",        tags=["feedback"])
app.include_router(threshold_profiles_router,   prefix="/api")
app.include_router(operational_technician_router, prefix="/api/supervisor/operational", tags=["supervisor-operational"])
app.include_router(apiculteur_operational_twin_router, prefix="/api", tags=["apiculteur-operational-twin"])
app.include_router(simulations_router,            prefix="/api", tags=["simulations"])
app.include_router(technician_interventions_router, prefix="/api/technician/interventions", tags=["technician-interventions"])
app.include_router(incident_coordination_supervisor_router, prefix="/api/supervisor/coordination", tags=["supervisor-coordination"])
app.include_router(incident_coordination_farmer_router, prefix="/api/apiculteur/coordination", tags=["farmer-coordination"])
app.include_router(coordination_communications_router, prefix="/api/coordination", tags=["coordination-communications"])
app.include_router(routes_messages.router, prefix="/api") # <-- Vérifiez cette ligne
app.include_router(
    hive_context_messages_router,
    prefix="/api",
    tags=["hive-context-messages"],
)
@app.get("/", tags=["root"])
async def root() -> dict:
    return {"name": app.title, "version": app.version, "env": settings.env}

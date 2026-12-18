"""FastAPI application entry point for MediMemory."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.routes import (
    ai,
    appointments,
    audit,
    auth_profile,
    dashboard,
    documents,
    emergency,
    family,
    medications,
    notifications,
    reminders,
    system,
    timeline,
    voice,
)
from app.services.scheduler import shutdown_scheduler, start_scheduler

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if not os.getenv("VERCEL"):
        start_scheduler()
    try:
        yield
    finally:
        if not os.getenv("VERCEL"):
            shutdown_scheduler()


app = FastAPI(
    title="MediMemory API",
    description="Personal Digital Medical-Record Management Platform API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(auth_profile.router)
app.include_router(dashboard.router)
app.include_router(documents.router)
app.include_router(ai.router)
app.include_router(voice.router)
app.include_router(medications.router)
app.include_router(reminders.router)
app.include_router(appointments.router)
app.include_router(family.router)
app.include_router(timeline.router)
app.include_router(emergency.router)
app.include_router(notifications.router)
app.include_router(audit.router)

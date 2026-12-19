"""Database engine, session management, and schema initialization."""

from __future__ import annotations

import os
from typing import Generator

# Fallback cleanly to pure-Python SQLAlchemy if Windows Application Control blocks Cython .pyd extensions
if os.name == "nt":
    os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT", "1")

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy models."""


def _build_engine(database_url: str):
    connect_args = {}
    engine_kwargs: dict = {"future": True}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        engine_kwargs["pool_pre_ping"] = True
        if os.getenv("VERCEL"):
            engine_kwargs["poolclass"] = NullPool

    engine = create_engine(database_url, connect_args=connect_args, **engine_kwargs)

    if database_url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.close()

    return engine


engine = _build_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db() -> None:
    """Create all database tables and apply lightweight additive migrations safely."""
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_additive_columns()


def _ensure_additive_columns() -> None:
    """Add new columns to existing prototype databases without losing user data."""
    inspector = inspect(engine)
    migrations = {
        "users": {
            "whatsapp_number": "ALTER TABLE users ADD COLUMN whatsapp_number VARCHAR(50) NOT NULL DEFAULT ''",
            "whatsapp_notifications_enabled": "ALTER TABLE users ADD COLUMN whatsapp_notifications_enabled BOOLEAN NOT NULL DEFAULT 0",
            "email_notifications_enabled": "ALTER TABLE users ADD COLUMN email_notifications_enabled BOOLEAN NOT NULL DEFAULT 1",
        },
        "notifications": {
            "whatsapp_status": "ALTER TABLE notifications ADD COLUMN whatsapp_status VARCHAR(32) NOT NULL DEFAULT 'disabled'",
            "whatsapp_error": "ALTER TABLE notifications ADD COLUMN whatsapp_error VARCHAR(300) NOT NULL DEFAULT ''",
            "email_status": "ALTER TABLE notifications ADD COLUMN email_status VARCHAR(32) NOT NULL DEFAULT 'disabled'",
            "email_error": "ALTER TABLE notifications ADD COLUMN email_error VARCHAR(300) NOT NULL DEFAULT ''",
        },
        "documents": {
            "encrypted_file_data": "ALTER TABLE documents ADD COLUMN encrypted_file_data TEXT NOT NULL DEFAULT ''",
        },
        "medication_reminders": {
            "timezone_offset_minutes": "ALTER TABLE medication_reminders ADD COLUMN timezone_offset_minutes INTEGER NOT NULL DEFAULT 0",
        },
    }
    is_sqlite = settings.database_url.startswith("sqlite")
    with engine.begin() as conn:
        for table_name, cols in migrations.items():
            if not inspector.has_table(table_name):
                continue
            existing = {c["name"] for c in inspector.get_columns(table_name)}
            for col_name, ddl in cols.items():
                if col_name not in existing:
                    if not is_sqlite:
                        ddl = ddl.replace("ADD COLUMN ", "ADD COLUMN IF NOT EXISTS ")
                        if "BOOLEAN" in ddl:
                            ddl = ddl.replace("DEFAULT 0", "DEFAULT FALSE").replace("DEFAULT 1", "DEFAULT TRUE")
                    conn.execute(text(ddl))


def get_db() -> Generator[Session, None, None]:
    """Yield a transactional database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

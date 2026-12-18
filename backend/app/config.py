"""Application configuration loading and startup validation."""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from pathlib import Path
from typing import List
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from cryptography.fernet import Fernet

logger = logging.getLogger("medimemory.config")

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv_file(env_path: Path) -> None:
    """Load key=value pairs from .env into os.environ without overwriting existing vars."""
    if not env_path.exists():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError as exc:
        logger.warning("Could not read .env file: %s", exc)


_load_dotenv_file(BASE_DIR / ".env")


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    """Validated runtime configuration for MediMemory."""

    app_name: str
    database_url: str
    demo_mode: bool
    supabase_url: str
    supabase_key: str
    supabase_service_role_key: str
    supabase_jwt_secret: str
    openai_api_key: str
    openai_model: str
    elevenlabs_api_key: str
    elevenlabs_voice_id: str
    encryption_key: str
    upload_dir: Path
    max_upload_mb: int
    neo4j_uri: str
    neo4j_username: str
    neo4j_password: str
    twilio_account_sid: str
    twilio_auth_token: str
    twilio_whatsapp_from: str
    whatsapp_cloud_token: str
    whatsapp_phone_number_id: str
    callmebot_apikey: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from_email: str
    smtp_from_name: str
    smtp_use_tls: bool
    resend_api_key: str
    resend_from_email: str
    cors_origins: List[str]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and (self.supabase_key or self.supabase_jwt_secret))

    @property
    def openai_configured(self) -> bool:
        return bool(self.openai_api_key)

    @property
    def elevenlabs_configured(self) -> bool:
        return bool(self.elevenlabs_api_key)

    @property
    def neo4j_configured(self) -> bool:
        return bool(self.neo4j_uri and self.neo4j_username and self.neo4j_password)

    @property
    def twilio_whatsapp_configured(self) -> bool:
        return bool(
            self.twilio_account_sid and self.twilio_auth_token and self.twilio_whatsapp_from
        )

    @property
    def meta_whatsapp_configured(self) -> bool:
        return bool(self.whatsapp_cloud_token and self.whatsapp_phone_number_id)

    @property
    def callmebot_whatsapp_configured(self) -> bool:
        return bool(self.callmebot_apikey)

    @property
    def whatsapp_configured(self) -> bool:
        return (
            self.twilio_whatsapp_configured
            or self.meta_whatsapp_configured
            or self.callmebot_whatsapp_configured
        )

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_user and self.smtp_password)

    @property
    def resend_configured(self) -> bool:
        return bool(self.resend_api_key)

    @property
    def email_configured(self) -> bool:
        return self.smtp_configured or self.resend_configured

    @property
    def database_backend(self) -> str:
        return "sqlite" if self.database_url.startswith("sqlite") else "postgresql"

    @property
    def database_persistent(self) -> bool:
        if self.database_backend != "sqlite":
            return True
        return "/tmp/" not in self.database_url and "\\tmp\\" not in self.database_url


def _normalize_database_url(raw_url: str) -> str:
    """Normalize Postgres connection URIs for SQLAlchemy + psycopg2 on serverless hosts."""
    url = raw_url.strip()
    if not url or url.startswith("sqlite"):
        return url

    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://") :]

    if url.startswith("postgresql"):
        parts = urlsplit(url)
        query_items = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k.lower() != "pgbouncer"]
        query_keys = {k.lower() for k, _ in query_items}
        host = (parts.hostname or "").lower()
        if host and host not in {"localhost", "127.0.0.1", "::1"} and "sslmode" not in query_keys:
            query_items.append(("sslmode", "require"))
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_items), parts.fragment))

    return url


def _resolve_encryption_key(demo_mode: bool) -> str:
    env_key = os.getenv("ENCRYPTION_KEY", "").strip()
    if env_key:
        try:
            Fernet(env_key.encode("utf-8"))
            return env_key
        except Exception as exc:
            raise RuntimeError(
                "Invalid ENCRYPTION_KEY format. Generate a valid Fernet key using: "
                "python -c \"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())\""
            ) from exc

    if not demo_mode:
        raise RuntimeError(
            "ENCRYPTION_KEY is required when DEMO_MODE=false. Generate one with: "
            "python -c \"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())\""
        )

    dev_key_file = (
        Path("/tmp/.dev_encryption.key") if os.getenv("VERCEL") else (BASE_DIR / ".dev_encryption.key")
    )
    if dev_key_file.exists():
        stored_key = dev_key_file.read_text(encoding="utf-8").strip()
        try:
            Fernet(stored_key.encode("utf-8"))
            return stored_key
        except Exception:
            pass

    generated = Fernet.generate_key().decode("utf-8")
    dev_key_file.write_text(generated, encoding="utf-8")
    logger.warning(
        "DEMO_MODE enabled without ENCRYPTION_KEY; generated local development key at %s",
        dev_key_file.name,
    )
    return generated


def load_settings() -> Settings:
    """Create and validate Settings from environment variables."""
    demo_mode = _parse_bool(os.getenv("DEMO_MODE"), default=True)
    is_vercel = bool(os.getenv("VERCEL"))
    default_upload = "/tmp/medimemory_uploads" if is_vercel else "./uploads"
    upload_dir_raw = os.getenv("UPLOAD_DIR", default_upload).strip() or default_upload
    upload_dir = Path(upload_dir_raw)
    if not upload_dir.is_absolute():
        upload_dir = (BASE_DIR / upload_dir).resolve()
    upload_dir.mkdir(parents=True, exist_ok=True)

    try:
        max_upload_mb = max(1, min(100, int(os.getenv("MAX_UPLOAD_MB", "10"))))
    except ValueError as exc:
        raise RuntimeError("MAX_UPLOAD_MB must be a positive integer.") from exc

    cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    cors_origins = [origin.strip() for origin in cors_raw.split(",") if origin.strip()]

    encryption_key = _resolve_encryption_key(demo_mode)

    default_db = (
        "sqlite:////tmp/medimemory.db"
        if is_vercel
        else f"sqlite:///{(BASE_DIR / 'medimemory.db').as_posix()}"
    )
    raw_db_url = (
        os.getenv("DATABASE_URL", "").strip()
        or os.getenv("POSTGRES_URL_NON_POOLING", "").strip()
        or os.getenv("POSTGRES_URL", "").strip()
        or os.getenv("POSTGRES_PRISMA_URL", "").strip()
        or os.getenv("SUPABASE_DB_URL", "").strip()
        or default_db
    )
    database_url = _normalize_database_url(raw_db_url)

    try:
        smtp_port = int(os.getenv("SMTP_PORT", "587").strip() or "587")
    except ValueError:
        smtp_port = 587

    return Settings(
        app_name=os.getenv("APP_NAME", "MediMemory").strip() or "MediMemory",
        database_url=database_url,
        demo_mode=demo_mode,
        supabase_url=os.getenv("SUPABASE_URL", "").strip(),
        supabase_key=(
            os.getenv("SUPABASE_KEY", "").strip()
            or os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
            or os.getenv("SUPABASE_ANON_KEY", "").strip()
        ),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        supabase_jwt_secret=os.getenv("SUPABASE_JWT_SECRET", "").strip(),
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
        elevenlabs_api_key=os.getenv("ELEVENLABS_API_KEY", "").strip(),
        elevenlabs_voice_id=os.getenv("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL").strip()
        or "EXAVITQu4vr4xnSDxMaL",
        encryption_key=encryption_key,
        upload_dir=upload_dir,
        max_upload_mb=max_upload_mb,
        neo4j_uri=os.getenv("NEO4J_URI", "").strip(),
        neo4j_username=os.getenv("NEO4J_USERNAME", "").strip(),
        neo4j_password=os.getenv("NEO4J_PASSWORD", "").strip(),
        twilio_account_sid=os.getenv("TWILIO_ACCOUNT_SID", "").strip(),
        twilio_auth_token=os.getenv("TWILIO_AUTH_TOKEN", "").strip(),
        twilio_whatsapp_from=os.getenv("TWILIO_WHATSAPP_FROM", "").strip(),
        whatsapp_cloud_token=os.getenv("WHATSAPP_CLOUD_TOKEN", "").strip(),
        whatsapp_phone_number_id=os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip(),
        callmebot_apikey=os.getenv("CALLMEBOT_APIKEY", "").strip(),
        smtp_host=os.getenv("SMTP_HOST", "smtp.gmail.com").strip() or "smtp.gmail.com",
        smtp_port=smtp_port,
        smtp_user=os.getenv("SMTP_USER", "").strip(),
        smtp_password=os.getenv("SMTP_PASSWORD", "").replace(" ", "").strip(),
        smtp_from_email=os.getenv("SMTP_FROM_EMAIL", "").strip(),
        smtp_from_name=os.getenv("SMTP_FROM_NAME", "MediMemory").strip() or "MediMemory",
        smtp_use_tls=_parse_bool(os.getenv("SMTP_USE_TLS"), default=True),
        resend_api_key=os.getenv("RESEND_API_KEY", "").strip(),
        resend_from_email=os.getenv("RESEND_FROM_EMAIL", "").strip(),
        cors_origins=cors_origins,
    )


settings = load_settings()

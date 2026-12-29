import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    """Application configuration loaded from environment variables."""

    env: str = os.getenv("ENV", "prod")
    public_host: str = os.getenv("PUBLIC_HOST", "localhost:8000")
    twilio_account_sid: str = os.getenv("TWILIO_ACCOUNT_SID", "")
    twilio_auth_token: str = os.getenv("TWILIO_AUTH_TOKEN", "")
    twilio_from_number: str = os.getenv("TWILIO_FROM_NUMBER", "")
    webhook_hmac_secret: str = os.getenv("WEBHOOK_HMAC_SECRET", "")
    validate_twilio_signature: bool = os.getenv("VALIDATE_TWILIO_SIGNATURE", "false").lower() == "true"
    openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "")
    openrouter_models: tuple[str, ...] = tuple(
        m.strip()
        for m in os.getenv(
            "OPENROUTER_MODELS", "google/gemini-2.5-flash,google/gemini-2.0-flash-001"
        ).split(",")
        if m.strip()
    )
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_models: tuple[str, ...] = tuple(
        m.strip()
        for m in os.getenv("GEMINI_MODELS", "gemini-2.5-flash,gemini-2.0-flash").split(",")
        if m.strip()
    )
    deepgram_api_key: str = os.getenv("DEEPGRAM_API_KEY", "")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./stayon.db")

    @property
    def sqlite_path(self) -> str:
        """Extract local filesystem path from sqlite:/// URL."""
        if self.database_url.startswith("sqlite:///"):
            return self.database_url[len("sqlite:///"):]
        return self.database_url

    @property
    def enforce_twilio_signature(self) -> bool:
        """Enforce Twilio webhook signature when auth token is set (unless ENV=dev) or explicitly enabled."""
        if self.validate_twilio_signature:
            return True
        return bool(self.twilio_auth_token) and self.env.lower() != "dev"


settings = Settings()

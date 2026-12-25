from functools import lru_cache
from typing import Any
from twilio.rest import Client
from app.config import settings


@lru_cache(maxsize=1)
def get_twilio_client() -> Client | None:
    """Return a cached Twilio REST client when credentials are configured."""
    if not settings.twilio_account_sid or not settings.twilio_auth_token:
        return None
    return Client(settings.twilio_account_sid, settings.twilio_auth_token)


def send_sms(to_phone: str, body: str) -> str | None:
    """Send an SMS via Twilio; returns MessageSid or None if unconfigured."""
    client = get_twilio_client()
    if client is None or not to_phone or not settings.twilio_from_number:
        return None
    msg = client.messages.create(to=to_phone, from_=settings.twilio_from_number, body=body)
    return msg.sid


def build_calm_alert_sms(room: str, tactic: str, quoted_evidence: str) -> str:
    """Format the calm, non-judgmental SMS alert with *9 and web swap instructions."""
    quote_part = f' ("{quoted_evidence}")' if quoted_evidence else ""
    return (
        f"StayOn noticed {tactic}{quote_part}. "
        "Slow down—you don't have to act right now. "
        f"Press *9 on your keypad or open https://{settings.public_host}/?room={room} to deploy the AI decoy."
    )


def build_summary_sms(sess: dict[str, Any]) -> str:
    """Format the post-call Scam Intelligence Card SMS."""
    room = sess.get("room", "unknown")
    iocs = sess.get("iocs", {})
    callbacks = ", ".join(iocs.get("callback_numbers", [])) or "none"
    refs = ", ".join(iocs.get("account_refs", [])) or "none"
    orgs = ", ".join(iocs.get("claimed_orgs", [])) or "none"
    rails = ", ".join(iocs.get("payment_rails", [])) or "none"
    return (
        f"StayOn Summary ({room}): risk={sess.get('max_risk', 'low')} | "
        f"tactic={sess.get('last_tactic', 'none')} | orgs={orgs} | "
        f"rails={rails} | callbacks={callbacks} | refs={refs}"
    )

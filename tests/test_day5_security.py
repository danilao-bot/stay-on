from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from twilio.request_validator import RequestValidator
from app.config import Settings
import app.main as main_mod
from app.store import SessionStore


def test_twilio_signature_validation_enforced_when_enabled(tmp_path):
    main_mod.store = SessionStore(str(tmp_path / "day5.db"))
    client = TestClient(main_mod.app)
    token = "test_auth_token_123"
    params = {"CallSid": "CA_SIG_1", "From": "+15551112222"}

    with patch(
        "app.main.settings",
        Settings(twilio_auth_token=token, validate_twilio_signature=True),
    ):
        bad = client.post("/voice/merge", data=params, headers={"X-Twilio-Signature": "invalid"})
        assert bad.status_code == 403

        url = "http://testserver/voice/merge"
        valid_sig = RequestValidator(token).compute_signature(url, params)
        ok = client.post("/voice/merge", data=params, headers={"X-Twilio-Signature": valid_sig})
        assert ok.status_code == 200
        assert "LS_CA_SIG_1" in ok.text


def test_render_blueprint_exists():
    content = Path("render.yaml").read_text(encoding="utf-8")
    assert "uvicorn app.main:app" in content
    assert "VALIDATE_TWILIO_SIGNATURE" in content

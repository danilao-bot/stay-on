import hashlib
import hmac
import json
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from app.config import Settings
import app.main as main_mod
from app.store import SessionStore


def _client_with_temp_store(tmp_path):
    main_mod.store = SessionStore(str(tmp_path / "day3.db"))
    return TestClient(main_mod.app)


def test_decoy_twiml_and_relay_twiml(tmp_path):
    client = _client_with_temp_store(tmp_path)

    conf_res = client.post("/voice/decoy-twiml?room=LS_CA555")
    assert conf_res.status_code == 200
    assert "<Conference" in conf_res.text
    assert 'muted="true"' in conf_res.text
    assert "LS_CA555" in conf_res.text

    relay_res = client.post("/voice/decoy-relay-twiml?room=LS_CA555")
    assert relay_res.status_code == 200
    assert "<ConversationRelay" in relay_res.text
    assert "/ws/decoy" in relay_res.text
    assert 'dtmfDetection="true"' in relay_res.text


def test_dtmf_swap_unmutes_decoy_mutes_victim_and_checks_hmac(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA300", "From": "+15553334444"})
    main_mod.store.set_legs("LS_CA300", decoy_sid="CA_DEC_300")
    main_mod.store.set_participant_joined("LS_CA300", "decoy", True, call_sid="CA_DEC_300")

    mock_client = MagicMock()
    payload = json.dumps({"room": "LS_CA300", "trigger": "sms_web"}).encode()

    with patch("app.main.settings", Settings(webhook_hmac_secret="topsecret")):
        bad = client.post(
            "/dtmf/swap",
            content=payload,
            headers={"content-type": "application/json", "X-StayOn-Signature": "bad"},
        )
        assert bad.status_code == 401

        good_sig = hmac.new(b"topsecret", payload, hashlib.sha256).hexdigest()
        with patch("app.main.get_twilio_client", return_value=mock_client), patch(
            "app.main.send_sms"
        ) as mock_sms:
            ok = client.post(
                "/dtmf/swap",
                content=payload,
                headers={"content-type": "application/json", "X-StayOn-Signature": good_sig},
            )
            assert ok.status_code == 200
            assert ok.json()["status"] == "decoy_active"
            assert mock_sms.call_count == 1

    # Verify both participant updates were issued (decoy unmuted, victim muted)
    calls = mock_client.conferences.return_value.participants.return_value.update.call_args_list
    assert {"muted": False} in [c.kwargs for c in calls]
    assert {"muted": True} in [c.kwargs for c in calls]
    assert client.get("/sessions/LS_CA300").json()["state"] == "DECOY_ACTIVE"


def test_ws_decoy_conversation_relay_and_ioc_capture(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA400", "From": "+15554445555"})

    with patch("app.main.send_sms"):
        with client.websocket_connect("/ws/decoy") as ws:
            ws.send_json({"type": "setup", "customParameters": {"room": "LS_CA400"}})
            ws.send_json({"type": "dtmf", "digit": "9"})
            ws.send_json({
                "type": "prompt",
                "voicePrompt": "Send a Wire transfer for case TX-9021 or call +1-555-0188 from Treasury.",
            })
            reply = ws.receive_json()
            assert reply["type"] == "text"
            assert reply["last"] is True
            assert len(reply["token"]) > 10

            ws.send_json({"type": "interrupt"})
            ws.send_json({"type": "stop"})

    sess = client.get("/sessions/LS_CA400").json()
    assert sess["state"] == "COMPLETED"
    assert "+1-555-0188" in sess["iocs"]["callback_numbers"]
    assert "TX-9021" in sess["iocs"]["account_refs"]
    assert "Treasury" in sess["iocs"]["claimed_orgs"]
    assert "Wire" in sess["iocs"]["payment_rails"]
    assert any(t["speaker"] == "decoy" for t in sess["transcript"])

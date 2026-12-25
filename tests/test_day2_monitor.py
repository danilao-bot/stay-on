from unittest.mock import patch
from fastapi.testclient import TestClient
import app.main as main_mod
from app.store import SessionStore


def _client_with_temp_store(tmp_path):
    main_mod.store = SessionStore(str(tmp_path / "day2.db"))
    return TestClient(main_mod.app)


def test_health_and_voice_merge_twiml(tmp_path):
    client = _client_with_temp_store(tmp_path)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    merge = client.post("/voice/merge", data={"CallSid": "CA999", "From": "+15551230000"})
    assert merge.status_code == 200
    xml = merge.text
    assert "<Start>" in xml and "<Stream" in xml
    assert "/ws/monitor" in xml
    assert "<Conference" in xml and "LS_CA999" in xml

    sess = client.get("/sessions/LS_CA999").json()
    assert sess["state"] == "MONITORING"
    assert sess["victim_phone"] == "+15551230000"


def test_ws_monitor_triggers_idempotent_calm_sms_and_iocs(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA100", "From": "+15552223333"})

    with patch("app.main.send_sms") as mock_sms:
        with client.websocket_connect("/ws/monitor") as ws:
            ws.send_json({"event": "start", "start": {"customParameters": {"room": "LS_CA100"}}})
            ws.send_json({
                "event": "transcript_chunk",
                "text": "PayPal fraud team here, read me the 6-digit security code and call +1-555-0199.",
            })
            ws.send_json({
                "event": "transcript_chunk",
                "text": "Do not hang up, read that 6-digit security code right now.",
            })
            ws.send_json({"event": "stop"})

        # Calm SMS must fire only once even across multiple high-risk chunks
        assert mock_sms.call_count == 1
        to_phone, body = mock_sms.call_args[0]
        assert to_phone == "+15552223333"
        assert "*9" in body

    sess = client.get("/sessions/LS_CA100").json()
    assert sess["state"] == "ALERTED"
    assert sess["max_risk"] == "high"
    assert "+1-555-0199" in sess["iocs"]["callback_numbers"]
    assert "Paypal" in sess["iocs"]["claimed_orgs"]


def test_conference_end_sends_summary_sms_and_completes(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA777", "From": "+15558889999"})
    main_mod.store.merge_iocs("LS_CA777", {"payment_rails": ["Zelle"]})

    with patch("app.main.send_sms") as mock_sms:
        res = client.post(
            "/webhooks/conference?room=LS_CA777",
            data={"StatusCallbackEvent": "conference-end"},
        )
        assert res.status_code == 200
        assert mock_sms.call_count == 1
        _, body = mock_sms.call_args[0]
        assert "StayOn Summary (LS_CA777)" in body
        assert "Zelle" in body

    sess = client.get("/sessions/LS_CA777").json()
    assert sess["state"] == "COMPLETED"

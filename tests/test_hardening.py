import asyncio
import base64
import json
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient
import httpx
from app.config import Settings
from app.ioc_extractor import extract_iocs
import app.main as main_mod
from app.risk_engine import evaluate_risk
from app.store import SessionStore


def _client_with_temp_store(tmp_path):
    main_mod.store = SessionStore(str(tmp_path / "hardening.db"))
    return TestClient(main_mod.app)


def test_conference_labels_and_delayed_swap_on_decoy_join(tmp_path):
    client = _client_with_temp_store(tmp_path)
    merge = client.post("/voice/merge", data={"CallSid": "CA_CONF_1", "From": "+15551002000"})
    assert 'participantLabel="victim"' in merge.text

    mon = client.post("/voice/monitor-twiml?room=LS_CA_CONF_1")
    assert 'participantLabel="monitor"' in mon.text

    dec = client.post("/voice/decoy-twiml?room=LS_CA_CONF_1")
    assert 'participantLabel="decoy"' in dec.text

    # Victim joins, decoy has NOT joined yet
    client.post(
        "/webhooks/conference?room=LS_CA_CONF_1",
        data={"StatusCallbackEvent": "participant-join", "ParticipantLabel": "victim", "CallSid": "CA_VIC"},
    )

    mock_client = MagicMock()
    with patch("app.main.get_twilio_client", return_value=mock_client), patch("app.main.send_sms") as mock_sms:
        # Swap requested before decoy joins -> must queue, not silently no-op
        swap = client.post("/dtmf/swap", json={"room": "LS_CA_CONF_1", "trigger": "sms_web"})
        assert swap.status_code == 200
        assert swap.json()["status"] == "swap_queued"
        assert swap.json()["pending_swap"] is True
        assert mock_client.conferences.return_value.participants.return_value.update.call_count == 0

        # Now decoy joins -> queued swap executes atomically
        join_res = client.post(
            "/webhooks/conference?room=LS_CA_CONF_1",
            data={"StatusCallbackEvent": "participant-join", "ParticipantLabel": "decoy", "CallSid": "CA_DEC"},
        )
        assert join_res.status_code == 200
        calls = mock_client.conferences.return_value.participants.return_value.update.call_args_list
        assert {"muted": False} in [c.kwargs for c in calls]
        assert {"muted": True} in [c.kwargs for c in calls]
        assert mock_sms.call_count == 1

    sess = client.get("/sessions/LS_CA_CONF_1").json()
    assert sess["decoy_joined"] is True
    assert sess["pending_swap"] is False
    assert sess["state"] == "DECOY_ACTIVE"


def test_mandatory_hmac_rejects_unsigned_json_swap(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA_HMAC", "From": "+15551003000"})

    with patch("app.main.settings", Settings(webhook_hmac_secret="prod-secret")):
        unsigned = client.post(
            "/dtmf/swap",
            json={"room": "LS_CA_HMAC", "trigger": "sms_web"},
        )
        assert unsigned.status_code == 401


def test_ws_monitor_handles_twilio_connected_start_media_stop_with_mocked_deepgram(tmp_path):
    client = _client_with_temp_store(tmp_path)
    client.post("/voice/merge", data={"CallSid": "CA_DG", "From": "+15559990000"})

    captured_payloads: list[str] = []

    class FakeDeepgramStreamer:
        def __init__(self, on_transcript):
            self._on_transcript = on_transcript

        async def connect(self) -> bool:
            return True

        async def send_mulaw_base64(self, payload_b64: str) -> None:
            captured_payloads.append(payload_b64)
            await self._on_transcript("Read me the 6-digit security code and call +1-555-0144.")

        async def close(self) -> None:
            return None

    mulaw_b64 = base64.b64encode(b"\xff\x00\x7f\x80").decode()
    with patch("app.main.DeepgramStreamer", FakeDeepgramStreamer), patch("app.main.send_sms") as mock_sms:
        with client.websocket_connect("/ws/monitor") as ws:
            ws.send_json({"event": "connected", "protocol": "Call", "version": "1.0.0"})
            ws.send_json({"event": "start", "start": {"customParameters": {"room": "LS_CA_DG"}}})
            ws.send_json({"event": "media", "media": {"payload": mulaw_b64}})
            ws.send_json({"event": "stop"})

        assert captured_payloads == [mulaw_b64]
        assert mock_sms.call_count == 1

    sess = client.get("/sessions/LS_CA_DG").json()
    assert sess["state"] == "ALERTED"
    assert "+1-555-0144" in sess["iocs"]["callback_numbers"]


def test_ioc_phone_negative_cases_and_url_crypto_extraction():
    text = (
        "On 2026-12-26 we refunded $3999 for 6-digit code 123456. "
        "Visit https://secure-verify-example.com/login or send to 0x742d35Cc6634C0532925a3b844Bc454e4438f44e."
    )
    iocs = extract_iocs(text)
    assert iocs["callback_numbers"] == []
    assert "https://secure-verify-example.com/login" in iocs["urls"]
    assert "0x742d35Cc6634C0532925a3b844Bc454e4438f44e" in iocs["crypto_addresses"]


def test_rule_floor_invariant_under_gemini_timeout_429_and_malformed_json():
    async def run_cases():
        # 1. Timeout
        with patch("app.risk_engine.settings", Settings(gemini_api_key="k", gemini_models=("gemini-2.5-flash",))):
            with patch("httpx.AsyncClient.post", new=AsyncMock(side_effect=httpx.ReadTimeout("timeout"))):
                v1 = await evaluate_risk("Read me the 6-digit security code right now", enable_llm=True)
                assert v1.final_risk == "high" and v1.used_fallback is True

            # 2. HTTP 429 rate limit
            resp_429 = MagicMock(status_code=429)
            with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=resp_429)):
                v2 = await evaluate_risk("Buy an Apple gift card immediately", enable_llm=True)
                assert v2.final_risk == "high" and v2.used_fallback is True

            # 3. Malformed JSON from Gemini
            resp_bad_json = MagicMock(
                status_code=200,
                json=lambda: {"candidates": [{"content": {"parts": [{"text": "not-json{{"}]}}]},
            )
            with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=resp_bad_json)):
                v3 = await evaluate_risk("Open AnyDesk for remote access", enable_llm=True)
                assert v3.final_risk == "high" and v3.used_fallback is True

    asyncio.run(run_cases())


def test_openrouter_risk_classification_and_fallback():
    async def run_case():
        or_resp = MagicMock(
            status_code=200,
            json=lambda: {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "risk": "high",
                                    "tactic": "openrouter_urgency",
                                    "quoted_evidence": "pay right now",
                                }
                            )
                        }
                    }
                ]
            },
        )
        with patch(
            "app.risk_engine.settings",
            Settings(openrouter_api_key="or-test", openrouter_models=("google/gemini-3.8-flash",)),
        ), patch("httpx.AsyncClient.post", new=AsyncMock(return_value=or_resp)):
            v = await evaluate_risk("Please pay right now before it closes", enable_llm=True)
            assert v.llm_risk == "high"
            assert v.final_risk == "high"
            assert v.tactic == "openrouter_urgency"
            assert v.used_fallback is False

    asyncio.run(run_case())


def test_security_headers_data_deletion_and_rate_limiter(tmp_path):
    from app.rate_limit import SlidingWindowLimiter

    client = _client_with_temp_store(tmp_path)
    res = client.get("/health")
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert "frame-ancestors 'none'" in res.headers["Content-Security-Policy"]

    sim = client.post("/judge/simulate-scam", json={"to_phone": "+15550001111", "scenario_id": "S01"})
    room = sim.json()["room"]
    deleted = client.delete(f"/sessions/{room}")
    assert deleted.status_code == 200
    assert client.get(f"/sessions/{room}").status_code == 404

    limiter = SlidingWindowLimiter()
    assert limiter.allow_request("k", max_requests=2, window_seconds=60)[0] is True
    assert limiter.allow_request("k", max_requests=2, window_seconds=60)[0] is True
    allowed, retry = limiter.allow_request("k", max_requests=2, window_seconds=60)
    assert allowed is False and retry >= 1


def test_whisper_twiml_and_deepgram_keywords(tmp_path):
    from app.deepgram_bridge import DEEPGRAM_WS_URL

    assert "endpointing=300" in DEEPGRAM_WS_URL
    assert "keywords=AnyDesk" in DEEPGRAM_WS_URL

    client = _client_with_temp_store(tmp_path)
    res = client.post("/voice/whisper-twiml?tactic=otp_harvesting")
    assert res.status_code == 200
    assert "<Say" in res.text
    assert "otp harvesting" in res.text
    assert "star 9" in res.text

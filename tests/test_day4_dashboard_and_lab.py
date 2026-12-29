import json
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
import app.main as main_mod
from app.store import SessionStore


def _client_with_temp_store(tmp_path):
    main_mod.store = SessionStore(str(tmp_path / "day4.db"))
    return TestClient(main_mod.app)


def test_dashboard_and_scenarios_endpoint(tmp_path):
    client = _client_with_temp_store(tmp_path)
    home = client.get("/")
    assert home.status_code == 200
    assert "StayOn" in home.text
    assert '<div id="root"></div>' in home.text

    scenarios = client.get("/judge/scenarios").json()
    assert len(scenarios) == 48
    assert sum(1 for s in scenarios if s["label"] == "scam") == 28
    assert sum(1 for s in scenarios if s["label"] == "legit") == 20


def test_judge_simulate_scam_local_pipeline_and_web_deploy(tmp_path):
    client = _client_with_temp_store(tmp_path)
    with patch("app.main.send_sms") as mock_sms:
        res = client.post(
            "/judge/simulate-scam",
            json={"to_phone": "+15557778888", "scenario_id": "S01"},
        )
        assert res.status_code == 200
        room = res.json()["room"]
        assert room == "LS_JUDGE_S01"

        adv = client.post("/judge/advance-call", json={"room": room})
        assert adv.status_code == 200
        assert adv.json()["state"] == "ALERTED"
        assert mock_sms.call_count == 1

    sess = client.get("/sessions/LS_JUDGE_S01").json()
    assert sess["state"] == "ALERTED"
    assert sess["max_risk"] == "high"
    assert sess["last_tactic"] == "otp_harvesting"

    # Judge clicks "Deploy Decoy" on the dashboard
    with patch("app.main.send_sms"):
        swap = client.post("/dtmf/swap", json={"room": "LS_JUDGE_S01", "trigger": "sms_web"})
        assert swap.status_code == 200
        assert swap.json()["state"] == "DECOY_ACTIVE"

        turn = client.post(
            "/judge/decoy-turn",
            json={
                "room": "LS_JUDGE_S01",
                "scammer_line": "Wire to TX-8841 or call +1-555-0194 from Treasury.",
            },
        )
        assert turn.status_code == 200
        assert "+1-555-0194" in turn.json()["iocs"]["callback_numbers"]

        end = client.post("/judge/end-call", json={"room": "LS_JUDGE_S01"})
        assert end.status_code == 200
        assert end.json()["state"] == "COMPLETED"


def test_health_providers_and_judge_deploy_decoy(tmp_path):
    client = _client_with_temp_store(tmp_path)
    hp = client.get("/health/providers")
    assert hp.status_code == 200
    assert "openrouter_configured" in hp.json()
    assert "deepgram_configured" in hp.json()

    sim = client.post("/judge/simulate-scam", json={"to_phone": "+15550001111", "scenario_id": "S01"})
    room = sim.json()["room"]
    dep = client.post("/judge/deploy-decoy", json={"room": room})
    assert dep.status_code == 200
    assert dep.json()["state"] == "DECOY_ACTIVE"


def test_cases_48_json_schema():
    cases = json.loads(Path("lab/cases_48.json").read_text(encoding="utf-8"))
    assert len(cases) == 48
    assert all({"id", "label", "category", "transcript"} <= set(c.keys()) for c in cases)

import asyncio
from unittest.mock import AsyncMock, patch
from app.ioc_extractor import extract_iocs
from app.models import CallState
from app.risk_engine import evaluate_risk
from app.store import SessionStore


def test_rule_floor_catches_high_risk_scam_signals():
    verdict = asyncio.run(
        evaluate_risk("Read me the 6-digit security code immediately", enable_llm=False)
    )
    assert verdict.rule_risk == "high"
    assert verdict.final_risk == "high"
    assert verdict.tactic == "otp_harvesting"
    assert "6-digit" in verdict.quoted_evidence


def test_rule_floor_leaves_legitimate_call_low():
    verdict = asyncio.run(
        evaluate_risk(
            "City Pharmacy: blood pressure refill expires at 6 PM, $15 copay at pickup.",
            enable_llm=False,
        )
    )
    assert verdict.final_risk == "low"


def test_unbendable_safety_floor_prevents_llm_downgrade():
    with patch(
        "app.risk_engine.classify_with_gemini_fallback",
        new=AsyncMock(return_value=("low", "false_negative", "", False)),
    ):
        verdict = asyncio.run(
            evaluate_risk("Buy an Apple card and read the numbers now", enable_llm=True)
        )
    assert verdict.rule_risk == "high"
    assert verdict.llm_risk == "low"
    assert verdict.final_risk == "high"


def test_llm_can_escalate_above_low_rule_floor():
    with patch(
        "app.risk_engine.classify_with_gemini_fallback",
        new=AsyncMock(return_value=("high", "social_engineering", "send it quietly", False)),
    ):
        verdict = asyncio.run(
            evaluate_risk("Please send it quietly before noon", enable_llm=True)
        )
    assert verdict.rule_risk == "low"
    assert verdict.llm_risk == "high"
    assert verdict.final_risk == "high"
    assert verdict.tactic == "social_engineering"


def test_forward_only_state_machine_and_idempotent_alert(tmp_path):
    store = SessionStore(str(tmp_path / "test.db"))
    sess = store.create_or_get("LS_1", victim_phone="+15550009999", victim_call_sid="CA1")
    assert sess["state"] == "MONITORING"

    ok, state = store.transition("LS_1", CallState.DECOY_ACTIVE)
    assert ok and state == "DECOY_ACTIVE"

    # Cannot regress back to MONITORING or ALERTED
    ok2, state2 = store.transition("LS_1", CallState.MONITORING)
    assert not ok2 and state2 == "DECOY_ACTIVE"
    ok3, state3 = store.transition("LS_1", CallState.ALERTED)
    assert not ok3 and state3 == "DECOY_ACTIVE"

    # Alert is idempotent
    assert store.mark_alerted_if_needed("LS_1", "high", "otp_harvesting", "6-digit") is True
    assert store.mark_alerted_if_needed("LS_1", "high", "otp_harvesting", "6-digit") is False

    # Complete and verify terminal lock
    ok4, state4 = store.transition("LS_1", CallState.COMPLETED)
    assert ok4 and state4 == "COMPLETED"
    ok5, state5 = store.transition("LS_1", CallState.DECOY_ACTIVE)
    assert not ok5 and state5 == "COMPLETED"


def test_ioc_extraction_and_store_merge(tmp_path):
    iocs = extract_iocs("Call +1-555-0194 ref TX-8841 from PayPal via Zelle")
    assert "+1-555-0194" in iocs["callback_numbers"]
    assert "TX-8841" in iocs["account_refs"]
    assert "Paypal" in iocs["claimed_orgs"]
    assert "Zelle" in iocs["payment_rails"]

    store = SessionStore(str(tmp_path / "ioc.db"))
    store.create_or_get("LS_IOC")
    merged = store.merge_iocs("LS_IOC", iocs)
    merged = store.merge_iocs("LS_IOC", {"payment_rails": ["Wire", "Zelle"]})
    assert merged["payment_rails"] == ["Wire", "Zelle"]

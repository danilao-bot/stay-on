from enum import Enum
from typing import Literal
from pydantic import BaseModel, Field

RiskLevel = Literal["low", "medium", "high"]
RISK_RANK: dict[str, int] = {"low": 0, "medium": 1, "high": 2}


class CallState(str, Enum):
    """Forward-only call guardian lifecycle states."""

    MONITORING = "MONITORING"
    ALERTED = "ALERTED"
    DECOY_ACTIVE = "DECOY_ACTIVE"
    COMPLETED = "COMPLETED"


ALLOWED_TRANSITIONS: dict[CallState, set[CallState]] = {
    CallState.MONITORING: {CallState.ALERTED, CallState.DECOY_ACTIVE, CallState.COMPLETED},
    CallState.ALERTED: {CallState.DECOY_ACTIVE, CallState.COMPLETED},
    CallState.DECOY_ACTIVE: {CallState.COMPLETED},
    CallState.COMPLETED: set(),
}


class IOCRecord(BaseModel):
    """Indicators of Compromise extracted from live scammer speech."""

    callback_numbers: list[str] = Field(default_factory=list)
    account_refs: list[str] = Field(default_factory=list)
    claimed_orgs: list[str] = Field(default_factory=list)
    payment_rails: list[str] = Field(default_factory=list)
    urls: list[str] = Field(default_factory=list)
    crypto_addresses: list[str] = Field(default_factory=list)


class RiskVerdict(BaseModel):
    """Combined deterministic + LLM risk evaluation output."""

    rule_risk: RiskLevel
    llm_risk: RiskLevel
    final_risk: RiskLevel
    tactic: str = "none"
    quoted_evidence: str = ""
    used_fallback: bool = False


class JudgeSimulateRequest(BaseModel):
    """Payload for Judge Mode outbound scenario simulation."""

    to_phone: str
    scenario_id: str = "S01"

import { useState } from "react";
import { Scenario, Session } from "../types";

interface JudgeControlPlaneProps {
  scenarios: Scenario[];
  sessions: Session[];
  activeSession: Session | null;
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  onSelectRoom: (room: string) => void;
  onSimulate: (scenarioId: string, phone: string) => Promise<void>;
  onDecoyTurn: (scammerLine: string) => Promise<void>;
  onEndCall: () => Promise<void>;
}

const STEP_LABELS: Record<string, string> = {
  MONITORING: "1. Listening",
  ALERTED: "2. Warning Sent",
  DECOY_ACTIVE: "3. StayOn Talking",
  COMPLETED: "4. Done",
};

const WHO_LABELS: Record<string, string> = {
  caller: "Caller",
  scammer: "Caller",
  decoy: "StayOn",
  system: "Note",
};

export function JudgeControlPlane({
  scenarios,
  sessions,
  activeSession,
  selectedScenarioId,
  onSelectScenario,
  onSelectRoom,
  onSimulate,
  onDecoyTurn,
  onEndCall,
}: JudgeControlPlaneProps) {
  const [phone, setPhone] = useState("");
  const [simulating, setSimulating] = useState(false);
  const [decoyBusy, setDecoyBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scammerLine, setScammerLine] = useState(
    "Send a Wire transfer for reference TX-8841 or call +1-555-0194 from Treasury right now."
  );

  const selectedScenario = scenarios.find((s) => s.id === selectedScenarioId);

  const handleSimulate = async () => {
    setSimulating(true);
    try {
      await onSimulate(selectedScenarioId, phone.trim() || "+15550001111");
    } finally {
      setSimulating(false);
    }
  };

  const handleDecoyTurn = async () => {
    if (!scammerLine.trim()) return;
    setDecoyBusy(true);
    try {
      await onDecoyTurn(scammerLine.trim());
    } finally {
      setDecoyBusy(false);
    }
  };

  const handleEndCall = async () => {
    setEnding(true);
    try {
      await onEndCall();
    } finally {
      setEnding(false);
    }
  };

  const handleCopySummary = async () => {
    if (!activeSession) return;
    const iocs = activeSession.iocs;
    const summary = [
      `StayOn Call Notes (${activeSession.room})`,
      `Status: ${activeSession.state} | Warning: ${activeSession.last_tactic}`,
      `Phone numbers: ${iocs.callback_numbers.join(", ") || "none"}`,
      `Reference IDs: ${iocs.account_refs.join(", ") || "none"}`,
      `Companies named: ${iocs.claimed_orgs.join(", ") || "none"}`,
      `Payment methods: ${iocs.payment_rails.join(", ") || "none"}`,
      `Links: ${(iocs.urls || []).join(", ") || "none"}`,
      `Crypto wallets: ${(iocs.crypto_addresses || []).join(", ") || "none"}`,
    ].join("\n");
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stages = ["MONITORING", "ALERTED", "DECOY_ACTIVE", "COMPLETED"] as const;

  const savedNotes = activeSession
    ? [
        { label: "Phone numbers", values: activeSession.iocs.callback_numbers, mono: true },
        { label: "Reference IDs", values: activeSession.iocs.account_refs, mono: true },
        { label: "Companies named", values: activeSession.iocs.claimed_orgs, mono: false },
        { label: "Payment methods", values: activeSession.iocs.payment_rails, mono: false },
        { label: "Links", values: activeSession.iocs.urls || [], mono: true },
        { label: "Crypto wallets", values: activeSession.iocs.crypto_addresses || [], mono: true },
      ].filter((item) => item.values.length > 0)
    : [];

  return (
    <div>
      <section className="card" aria-label="Pick a Sample Call">
        <h3 className="card-title">Pick a sample call</h3>
        <div className="row" style={{ marginBottom: "10px" }}>
          <select
            aria-label="Select Scenario"
            title={selectedScenario ? `${selectedScenario.id}: ${selectedScenario.transcript}` : ""}
            value={selectedScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            style={{ flex: 2, minWidth: "240px" }}
          >
            {scenarios.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label === "scam" ? "Scam" : "Normal"} · {c.category} ({c.id})
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Your Phone Number"
            placeholder="Phone number (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            style={{ flex: 1, minWidth: "170px" }}
          />
          <button
            className="btn btn-primary"
            disabled={simulating || scenarios.length === 0}
            onClick={handleSimulate}
          >
            {simulating ? "Starting..." : "Start Sample Call"}
          </button>
        </div>

        {sessions.length > 0 && (
          <div className="row">
            <span style={{ fontSize: "0.86rem", color: "#475569", fontWeight: 700 }}>
              Recent calls:
            </span>
            <select
              aria-label="Recent Calls"
              value={activeSession?.room || ""}
              onChange={(e) => onSelectRoom(e.target.value)}
              style={{ maxWidth: "320px" }}
            >
              {sessions.map((s) => (
                <option key={s.room} value={s.room}>
                  {s.room} · {STEP_LABELS[s.state] || s.state}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      <section className="card" aria-label="What Is Happening">
        <h3 className="card-title">What&apos;s happening now</h3>
        <div className="steps-bar">
          {stages.map((st) => {
            let cls = "step-pill";
            if (activeSession?.state === st) {
              if (st === "ALERTED") cls += " alerted";
              else if (st === "DECOY_ACTIVE") cls += " decoy";
              else cls += " active";
            }
            return (
              <div key={st} className={cls}>
                {STEP_LABELS[st]}
              </div>
            );
          })}
        </div>

        {!activeSession ? (
          <p style={{ margin: 0, color: "#475569", fontSize: "0.94rem" }}>
            Click <strong>Start Sample Call</strong> above to watch StayOn check a call.
          </p>
        ) : (
          <div className="info-list">
            <div className="info-row">
              <span className="info-label">Risk level</span>
              <span className={`badge ${activeSession.max_risk}`}>{activeSession.max_risk}</span>
            </div>
            <div className="info-row">
              <span className="info-label">Why we paused</span>
              <span>{(activeSession.last_tactic || "nothing suspicious").replace(/_/g, " ")}</span>
            </div>
            <div className="info-row">
              <span className="info-label">Words heard</span>
              <span>
                {activeSession.last_quote ? `"${activeSession.last_quote}"` : "No warning words"}
              </span>
            </div>
          </div>
        )}
      </section>

      {activeSession?.state === "DECOY_ACTIVE" && (
        <section className="card" aria-label="Test What Happens Next">
          <h3 className="card-title">Test what happens next</h3>
          <div className="row">
            <input
              type="text"
              aria-label="What the caller says next"
              value={scammerLine}
              onChange={(e) => setScammerLine(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn btn-safe" disabled={decoyBusy} onClick={handleDecoyTurn}>
              {decoyBusy ? "Replying..." : "Send Caller Reply"}
            </button>
            <button className="btn btn-secondary" disabled={ending} onClick={handleEndCall}>
              {ending ? "Finishing..." : "Finish Call"}
            </button>
          </div>
        </section>
      )}

      <section className="card" aria-label="Saved Call Notes">
        <div className="card-head">
          <h3 className="card-title">Saved call notes</h3>
          {activeSession && (
            <button
              className="btn btn-secondary"
              style={{ minHeight: "34px", padding: "4px 12px", fontSize: "0.85rem" }}
              onClick={handleCopySummary}
            >
              {copied ? "Copied ✓" : "Copy Notes"}
            </button>
          )}
        </div>
        {!activeSession || savedNotes.length === 0 ? (
          <p style={{ margin: 0, color: "#475569", fontSize: "0.94rem" }}>
            No phone numbers, links, or payment details captured yet.
          </p>
        ) : (
          <div className="info-list">
            {savedNotes.map((item) => (
              <div className="info-row" key={item.label}>
                <span className="info-label">{item.label}</span>
                <span className={item.mono ? "mono" : ""}>{item.values.join(", ")}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" aria-label="Call Conversation">
        <h3 className="card-title">Call conversation</h3>
        <div className="chat-list">
          {!activeSession || activeSession.transcript.length === 0 ? (
            <div className="chat-bubble" style={{ color: "#475569" }}>
              Conversation lines will appear here once a call starts.
            </div>
          ) : (
            activeSession.transcript.map((line, i) => (
              <div className="chat-bubble" key={`${line.ts}-${i}`}>
                <span className={`chat-who ${line.speaker}`}>
                  {WHO_LABELS[line.speaker] || line.speaker}
                </span>
                {line.text}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

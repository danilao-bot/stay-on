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
      `StayOn Scam Intelligence Card (${activeSession.room})`,
      `State: ${activeSession.state} | Max Risk: ${activeSession.max_risk} | Tactic: ${activeSession.last_tactic}`,
      `Callbacks: ${iocs.callback_numbers.join(", ") || "none"}`,
      `Account Refs: ${iocs.account_refs.join(", ") || "none"}`,
      `Claimed Orgs: ${iocs.claimed_orgs.join(", ") || "none"}`,
      `Payment Rails: ${iocs.payment_rails.join(", ") || "none"}`,
    ].join("\n");
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stages = ["MONITORING", "ALERTED", "DECOY_ACTIVE", "COMPLETED"] as const;

  return (
    <div>
      <section className="panel" aria-label="Judge Mode Launcher">
        <h2>Judge Mode · Zero-Login Simulator</h2>
        <div className="row" style={{ marginBottom: "10px" }}>
          <select
            aria-label="Select Scenario"
            value={selectedScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            style={{ flex: 2, minWidth: "260px" }}
          >
            {scenarios.map((c) => (
              <option key={c.id} value={c.id}>
                [{c.label.toUpperCase()} · {c.category}] {c.id}: {c.transcript.slice(0, 52)}...
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Phone Number"
            placeholder="+15550001111 (optional in local mode)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            style={{ flex: 1, minWidth: "210px" }}
          />
          <button className="btn btn-primary" disabled={simulating || scenarios.length === 0} onClick={handleSimulate}>
            {simulating ? "Connecting..." : "Simulate Call"}
          </button>
        </div>

        {sessions.length > 0 && (
          <div className="row">
            <span style={{ fontSize: "0.88rem", color: "#475569", fontWeight: 700 }}>
              Active Ledger:
            </span>
            <select
              aria-label="Active Session"
              value={activeSession?.room || ""}
              onChange={(e) => onSelectRoom(e.target.value)}
              style={{ maxWidth: "360px" }}
            >
              {sessions.map((s) => (
                <option key={s.room} value={s.room}>
                  {s.room} ({s.state})
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      <section className="panel" aria-label="State Machine and Risk Floor">
        <h2>Forward-Only State Machine &amp; Safety Floor</h2>
        <div className="pipeline">
          {stages.map((st, idx) => {
            let cls = "stage";
            if (activeSession?.state === st) {
              if (st === "ALERTED") cls += " alerted";
              else if (st === "DECOY_ACTIVE") cls += " decoy";
              else cls += " active";
            }
            return (
              <div key={st} className={cls}>
                {idx + 1}. {st}
              </div>
            );
          })}
        </div>

        {!activeSession ? (
          <p style={{ margin: 0, color: "#475569" }}>
            No active call yet. Click <strong>Simulate Call</strong> above to watch StayOn evaluate
            a call in real time.
          </p>
        ) : (
          <>
            <div className="kv">
              <span>Room ID</span>
              <span className="mono">{activeSession.room}</span>
            </div>
            <div className="kv">
              <span>Max Risk</span>
              <span>
                <span className={`badge ${activeSession.max_risk}`}>{activeSession.max_risk}</span>
              </span>
            </div>
            <div className="kv">
              <span>Detected Tactic</span>
              <span>{activeSession.last_tactic || "none"}</span>
            </div>
            <div className="kv">
              <span>Quoted Evidence</span>
              <span>{activeSession.last_quote ? `"${activeSession.last_quote}"` : "No trigger quoted"}</span>
            </div>
          </>
        )}
      </section>

      {activeSession?.state === "DECOY_ACTIVE" && (
        <section className="panel" aria-label="Live Decoy Simulator">
          <h2>AI Decoy ConversationRelay · Test Barge-In &amp; IOC Capture</h2>
          <div className="row" style={{ marginBottom: "10px" }}>
            <input
              type="text"
              aria-label="Scammer line"
              value={scammerLine}
              onChange={(e) => setScammerLine(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn btn-emerald" disabled={decoyBusy} onClick={handleDecoyTurn}>
              {decoyBusy ? "Decoy Replying..." : "Send Scammer Line"}
            </button>
            <button className="btn btn-secondary" disabled={ending} onClick={handleEndCall}>
              {ending ? "Ending..." : "End Call & Generate Card"}
            </button>
          </div>
        </section>
      )}

      <section className="panel" aria-label="Scam Intelligence Card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: "10px" }}>
          <h2 style={{ margin: 0 }}>Scam Intelligence Card (IOCs)</h2>
          {activeSession && (
            <button className="btn btn-secondary" style={{ minHeight: "38px", padding: "6px 14px", fontSize: "0.86rem" }} onClick={handleCopySummary}>
              {copied ? "Copied ✓" : "Copy Summary"}
            </button>
          )}
        </div>
        {!activeSession ? (
          <p style={{ margin: 0, color: "#475569" }}>
            Extracted callback numbers, reference IDs, claimed organizations, and payment rails
            will appear here.
          </p>
        ) : (
          <>
            <div className="kv">
              <span>Callback Numbers</span>
              <span className="mono">{activeSession.iocs.callback_numbers.join(", ") || "None captured yet"}</span>
            </div>
            <div className="kv">
              <span>Account Refs</span>
              <span className="mono">{activeSession.iocs.account_refs.join(", ") || "None captured yet"}</span>
            </div>
            <div className="kv">
              <span>Claimed Orgs</span>
              <span>{activeSession.iocs.claimed_orgs.join(", ") || "None captured yet"}</span>
            </div>
            <div className="kv">
              <span>Payment Rails</span>
              <span>{activeSession.iocs.payment_rails.join(", ") || "None captured yet"}</span>
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Live Transcript">
        <h2>Live Transcript</h2>
        <div className="transcript-list">
          {!activeSession || activeSession.transcript.length === 0 ? (
            <div className="transcript-item" style={{ color: "#475569" }}>
              Waiting for call audio...
            </div>
          ) : (
            activeSession.transcript.map((line, i) => (
              <div className="transcript-item" key={`${line.ts}-${i}`}>
                <span className={`speaker-tag ${line.speaker}`}>{line.speaker}</span>
                {line.text}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

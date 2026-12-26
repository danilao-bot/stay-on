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

const STAGE_LABELS: Record<string, string> = {
  MONITORING: "1. Monitoring",
  ALERTED: "2. Alerted",
  DECOY_ACTIVE: "3. Decoy Active",
  COMPLETED: "4. Completed",
};

const SPEAKER_LABELS: Record<string, string> = {
  caller: "Caller",
  scammer: "Caller",
  decoy: "Guardian",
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
      `StayOn Call Summary (${activeSession.room})`,
      `Stage: ${activeSession.state} | Signal: ${activeSession.max_risk} | Reason: ${activeSession.last_tactic}`,
      `Callback Numbers: ${iocs.callback_numbers.join(", ") || "none"}`,
      `Account Refs: ${iocs.account_refs.join(", ") || "none"}`,
      `Claimed Orgs: ${iocs.claimed_orgs.join(", ") || "none"}`,
      `Payment Rails: ${iocs.payment_rails.join(", ") || "none"}`,
      `URLs / Domains: ${(iocs.urls || []).join(", ") || "none"}`,
      `Crypto / Wallets: ${(iocs.crypto_addresses || []).join(", ") || "none"}`,
    ].join("\n");
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stages = ["MONITORING", "ALERTED", "DECOY_ACTIVE", "COMPLETED"] as const;

  return (
    <div>
      <section className="panel" aria-label="Call Simulator">
        <h2>Simulator</h2>
        <div className="row" style={{ marginBottom: "10px" }}>
          <select
            aria-label="Select Scenario"
            title={
              selectedScenario
                ? `[${selectedScenario.label.toUpperCase()} · ${selectedScenario.category}] ${selectedScenario.id}: ${selectedScenario.transcript}`
                : ""
            }
            value={selectedScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            style={{ flex: 2, minWidth: "240px" }}
          >
            {scenarios.map((c) => (
              <option
                key={c.id}
                value={c.id}
                title={`[${c.label.toUpperCase()} · ${c.category}] ${c.id}: ${c.transcript}`}
              >
                {c.id} · {c.category} — {c.transcript.slice(0, 44)}...
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Phone Number"
            placeholder="+15550001111 (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            style={{ flex: 1, minWidth: "180px" }}
          />
          <button
            className="btn btn-primary"
            disabled={simulating || scenarios.length === 0}
            onClick={handleSimulate}
          >
            {simulating ? "Connecting..." : "Simulate Call"}
          </button>
        </div>

        {sessions.length > 0 && (
          <div className="row">
            <span style={{ fontSize: "0.86rem", color: "#475569", fontWeight: 700 }}>
              Active Room:
            </span>
            <select
              aria-label="Active Session"
              value={activeSession?.room || ""}
              onChange={(e) => onSelectRoom(e.target.value)}
              style={{ maxWidth: "340px" }}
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

      <section className="panel" aria-label="Call Progress">
        <h2>Call Progress</h2>
        <div className="timeline">
          {stages.map((st) => {
            let cls = "stage";
            if (activeSession?.state === st) {
              if (st === "ALERTED") cls += " alerted";
              else if (st === "DECOY_ACTIVE") cls += " decoy";
              else cls += " active";
            }
            return (
              <div key={st} className={cls}>
                {STAGE_LABELS[st]}
              </div>
            );
          })}
        </div>

        {!activeSession ? (
          <p style={{ margin: 0, color: "#475569", fontSize: "0.94rem" }}>
            No call selected. Choose a scenario above and click <strong>Simulate Call</strong>.
          </p>
        ) : (
          <>
            <div className="kv">
              <span>Room</span>
              <span className="mono">{activeSession.room}</span>
            </div>
            <div className="kv">
              <span>Signal</span>
              <span>
                <span className={`badge ${activeSession.max_risk}`}>{activeSession.max_risk}</span>
              </span>
            </div>
            <div className="kv">
              <span>Reason</span>
              <span>{(activeSession.last_tactic || "none").replace(/_/g, " ")}</span>
            </div>
            <div className="kv">
              <span>Quoted line</span>
              <span>
                {activeSession.last_quote ? `"${activeSession.last_quote}"` : "No trigger quoted"}
              </span>
            </div>
          </>
        )}
      </section>

      {activeSession?.state === "DECOY_ACTIVE" && (
        <section className="panel" aria-label="Live Handoff">
          <h2>Live Handoff</h2>
          <div className="row">
            <input
              type="text"
              aria-label="Caller line"
              value={scammerLine}
              onChange={(e) => setScammerLine(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn btn-safe" disabled={decoyBusy} onClick={handleDecoyTurn}>
              {decoyBusy ? "Sending..." : "Send Line"}
            </button>
            <button className="btn btn-secondary" disabled={ending} onClick={handleEndCall}>
              {ending ? "Ending..." : "End Call"}
            </button>
          </div>
        </section>
      )}

      <section className="panel" aria-label="Details Found">
        <div className="panel-header">
          <h2>Details Found</h2>
          {activeSession && (
            <button
              className="btn btn-secondary"
              style={{ minHeight: "34px", padding: "4px 12px", fontSize: "0.84rem" }}
              onClick={handleCopySummary}
            >
              {copied ? "Copied" : "Copy Summary"}
            </button>
          )}
        </div>
        {!activeSession ? (
          <p style={{ margin: 0, color: "#475569", fontSize: "0.94rem" }}>
            Callback numbers, account references, organizations, payment methods, links, and
            wallet addresses will appear here.
          </p>
        ) : (
          <>
            <div className="kv">
              <span>Callback Numbers</span>
              <span className="mono">
                {activeSession.iocs.callback_numbers.join(", ") || "None captured"}
              </span>
            </div>
            <div className="kv">
              <span>Account Refs</span>
              <span className="mono">
                {activeSession.iocs.account_refs.join(", ") || "None captured"}
              </span>
            </div>
            <div className="kv">
              <span>Claimed Orgs</span>
              <span>{activeSession.iocs.claimed_orgs.join(", ") || "None captured"}</span>
            </div>
            <div className="kv">
              <span>Payment Rails</span>
              <span>{activeSession.iocs.payment_rails.join(", ") || "None captured"}</span>
            </div>
            <div className="kv">
              <span>URLs / Domains</span>
              <span className="mono">
                {(activeSession.iocs.urls || []).join(", ") || "None captured"}
              </span>
            </div>
            <div className="kv">
              <span>Crypto / Wallets</span>
              <span className="mono">
                {(activeSession.iocs.crypto_addresses || []).join(", ") || "None captured"}
              </span>
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Transcript">
        <h2>Transcript</h2>
        <div className="transcript-list">
          {!activeSession || activeSession.transcript.length === 0 ? (
            <div className="transcript-item" style={{ color: "#475569" }}>
              Waiting for call audio...
            </div>
          ) : (
            activeSession.transcript.map((line, i) => (
              <div className="transcript-item" key={`${line.ts}-${i}`}>
                <span className={`speaker-tag ${line.speaker}`}>
                  {SPEAKER_LABELS[line.speaker] || line.speaker}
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

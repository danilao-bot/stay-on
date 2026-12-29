import { useState } from "react";
import { Scenario, Session } from "../types";

interface JudgeControlPlaneProps {
  scenarios: Scenario[];
  sessions: Session[];
  activeSession: Session | null;
  selectedScenarioId: string;
  swapping: boolean;
  micActive: boolean;
  micError: string;
  onSelectScenario: (id: string) => void;
  onSelectRoom: (room: string) => void;
  onSimulate: (scenarioId: string, phone: string) => Promise<void>;
  onToggleMic: () => Promise<void>;
  onDeployDecoy: () => Promise<void>;
  onDecoyTurn: (scammerLine: string) => Promise<void>;
  onEndCall: () => Promise<void>;
  onDeleteRoom: (room: string) => Promise<void>;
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

function renderHighlightedText(text: string, quote: string) {
  if (!quote) return text;
  const idx = text.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="highlight-word">{text.slice(idx, idx + quote.length)}</span>
      {text.slice(idx + quote.length)}
    </>
  );
}

export function JudgeControlPlane({
  scenarios,
  sessions,
  activeSession,
  selectedScenarioId,
  swapping,
  micActive,
  micError,
  onSelectScenario,
  onSelectRoom,
  onSimulate,
  onToggleMic,
  onDeployDecoy,
  onDecoyTurn,
  onEndCall,
  onDeleteRoom,
}: JudgeControlPlaneProps) {
  const [phone, setPhone] = useState("");
  const [showPhone, setShowPhone] = useState(false);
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
      <section className="card" aria-label="Choose a Sample Call">
        <div className="card-head">
          <h3 className="card-title">Judge Zone · Choose a Call</h3>
          {sessions.length > 1 && (
            <select
              aria-label="Recent Calls"
              value={activeSession?.room || ""}
              onChange={(e) => onSelectRoom(e.target.value)}
              style={{ maxWidth: "230px", minHeight: "36px", padding: "4px 10px" }}
            >
              {sessions.map((s) => (
                <option key={s.room} value={s.room}>
                  {s.room} ({STEP_LABELS[s.state] || s.state})
                </option>
              ))}
            </select>
          )}
        </div>

        {scenarios.length === 0 ? (
          <div className="skeleton-line" aria-label="Loading sample calls" />
        ) : (
          <div className="row">
            <select
              aria-label="Select Scenario"
              title={selectedScenario ? `${selectedScenario.id}: ${selectedScenario.transcript}` : ""}
              value={selectedScenarioId}
              onChange={(e) => onSelectScenario(e.target.value)}
              style={{ flex: 2, minWidth: "220px" }}
            >
              {scenarios.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} · {c.category} ({c.label === "scam" ? "Scam" : "Normal"})
                </option>
              ))}
            </select>
            {showPhone && (
              <input
                type="text"
                aria-label="Your Phone Number"
                placeholder="+15550001111"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                style={{ flex: 1, minWidth: "150px" }}
              />
            )}
            <button
              className="btn btn-secondary"
              style={{ minHeight: "44px", padding: "8px 12px", fontSize: "0.86rem" }}
              type="button"
              onClick={() => setShowPhone((v) => !v)}
            >
              {showPhone ? "Hide Phone" : "+ Real Phone"}
            </button>
            <button
              className="btn btn-primary"
              disabled={simulating}
              onClick={handleSimulate}
            >
              {simulating ? "Starting..." : "Start Call"}
            </button>
            <button
              className={`btn ${micActive ? "btn-handoff" : "btn-secondary"}`}
              style={micActive ? { width: "auto", minHeight: "44px" } : undefined}
              type="button"
              onClick={onToggleMic}
            >
              {micActive ? "Stop Mic" : "Use Live Mic"}
            </button>
          </div>
        )}
        {micError && (
          <p style={{ margin: "10px 0 0", color: "#9e3528", fontSize: "0.9rem", fontWeight: 700 }}>
            {micError}
          </p>
        )}
      </section>

      <section className="card" aria-label="What Is Happening">
        <div className="card-head">
          <h3 className="card-title">What&apos;s Happening</h3>
          {activeSession && (
            <div style={{ display: "inline-flex", gap: "8px" }}>
              {activeSession.state === "COMPLETED" && (
                <button
                  className="btn btn-primary"
                  style={{ minHeight: "36px", padding: "6px 14px", fontSize: "0.86rem" }}
                  onClick={handleSimulate}
                >
                  Start Fresh Call →
                </button>
              )}
              <button
                className="btn btn-secondary"
                style={{ minHeight: "36px", padding: "6px 12px", fontSize: "0.84rem" }}
                onClick={() => onDeleteRoom(activeSession.room)}
              >
                Delete Data
              </button>
            </div>
          )}
        </div>
        <div className="steps-bar">
          {stages.map((st) => {
            let cls = "step-block";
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
          <p style={{ margin: 0, color: "#57534e", fontSize: "0.94rem" }}>
            Click <strong>Start Call</strong> above to begin.
          </p>
        ) : (
          <div className="info-list">
            <div className="info-row">
              <span className="info-label">Next step</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                {activeSession.state === "MONITORING" && (
                  <>
                    <span style={{ fontWeight: 700, color: "#35546e" }}>
                      Listening to caller...
                    </span>
                    <button
                      className="btn btn-secondary"
                      style={{ minHeight: "34px", padding: "4px 12px", fontSize: "0.84rem" }}
                      disabled={swapping}
                      onClick={onDeployDecoy}
                    >
                      {swapping ? "Swapping..." : "Step 3: Take Over Now →"}
                    </button>
                  </>
                )}
                {activeSession.state === "ALERTED" && (
                  <button
                    className="btn btn-handoff"
                    style={{ minHeight: "38px", width: "auto", padding: "6px 14px", fontSize: "0.88rem" }}
                    disabled={swapping}
                    onClick={onDeployDecoy}
                  >
                    {swapping ? "Taking over..." : "Step 3: Let StayOn Take Over (*9) →"}
                  </button>
                )}
                {activeSession.state === "DECOY_ACTIVE" && (
                  <span style={{ fontWeight: 700, color: "#3f6254" }}>
                    Send a caller reply below, then click Finish Call →
                  </span>
                )}
                {activeSession.state === "COMPLETED" && (
                  <span style={{ fontWeight: 700, color: "#3f6254" }}>
                    Done — copy notes below or click Start Fresh Call.
                  </span>
                )}
              </span>
            </div>
            <div className="info-row">
              <span className="info-label">Concern level</span>
              <span className={`tag-square ${activeSession.max_risk}`}>
                {activeSession.max_risk}
              </span>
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
          <h3 className="card-title">Test What Happens Next</h3>
          <div className="row" style={{ marginBottom: "10px" }}>
            <button
              className="btn btn-secondary"
              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.84rem" }}
              disabled={decoyBusy}
              onClick={() => onDecoyTurn("Send a Wire transfer for reference TX-8841 from Treasury.")}
            >
              Preset: Wire TX-8841
            </button>
            <button
              className="btn btn-secondary"
              style={{ minHeight: "34px", padding: "4px 10px", fontSize: "0.84rem" }}
              disabled={decoyBusy}
              onClick={() => onDecoyTurn("Call my direct desk back at +1-555-0194 immediately.")}
            >
              Preset: Callback +1-555-0194
            </button>
          </div>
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
              {ending ? "Finishing..." : "Finish Call →"}
            </button>
          </div>
        </section>
      )}

      {activeSession && (
        <section className="card" aria-label="Saved Call Notes">
          <div className="card-head">
            <h3 className="card-title">Saved Call Notes</h3>
            <button
              className="btn btn-secondary"
              style={{ minHeight: "34px", padding: "4px 12px", fontSize: "0.85rem" }}
              onClick={handleCopySummary}
            >
              {copied ? "Copied ✓" : "Copy Notes"}
            </button>
          </div>
          {savedNotes.length === 0 ? (
            <p style={{ margin: 0, color: "#57534e", fontSize: "0.94rem" }}>
              No phone numbers, links, or payment details captured yet.
            </p>
          ) : (
            <div className="info-list">
              {savedNotes.map((item) => (
                <div className="info-row" key={item.label}>
                  <span className="info-label">{item.label}</span>
                  <div className="chip-row">
                    {item.values.map((val) => (
                      <span className={`note-tag ${item.mono ? "mono" : ""}`} key={val}>
                        {val}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeSession && (
        <section className="card" aria-label="Call Conversation">
          <h3 className="card-title">Call Conversation</h3>
          <div className="chat-list">
            {activeSession.transcript.length === 0 ? (
              <div className="chat-bubble" style={{ color: "#57534e" }}>
                Listening for caller speech...
              </div>
            ) : (
              activeSession.transcript.map((line, i) => (
                <div className="chat-bubble" key={`${line.ts}-${i}`}>
                  <span className={`chat-who ${line.speaker}`}>
                    {WHO_LABELS[line.speaker] || line.speaker}
                  </span>
                  {renderHighlightedText(line.text, activeSession.last_quote)}
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}

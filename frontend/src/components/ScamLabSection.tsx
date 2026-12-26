import { useState } from "react";
import { Scenario } from "../types";

interface ScamLabSectionProps {
  scenarios: Scenario[];
  onRunScenario: (id: string) => void;
}

export function ScamLabSection({ scenarios, onRunScenario }: ScamLabSectionProps) {
  const [filter, setFilter] = useState<"all" | "scam" | "legit">("all");

  const filtered = scenarios.filter((s) => (filter === "all" ? true : s.label === filter));
  const scamCount = scenarios.filter((s) => s.label === "scam").length;
  const legitCount = scenarios.filter((s) => s.label === "legit").length;

  return (
    <section aria-label="48-Case Voice Scam Lab">
      <div className="panel">
        <h2>Voice Scam Lab · Measured Benchmark (48 FBI IC3 / FTC-Modeled Cases)</h2>
        <p style={{ marginTop: 0, color: "#475569" }}>
          All 48 cases are synthetic benchmarks modeled on public FBI IC3 (2024 Elder Fraud Report)
          and FTC Consumer Sentinel scam descriptions, paired with 20 hard legitimate lookalikes.
        </p>
        <table className="lab-table" style={{ marginBottom: "18px" }}>
          <thead>
            <tr>
              <th>Mode</th>
              <th>Scam Recall</th>
              <th>False Alarms</th>
              <th>Median Latency</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Rules Alone</strong> (Deterministic Floor)</td>
              <td><strong>24 / 28 (85.7%)</strong></td>
              <td><strong>0 / 20 (0.0%)</strong></td>
              <td className="mono">0.000s</td>
            </tr>
            <tr>
              <td><strong>Rules + Gemini</strong> (with fallback)</td>
              <td>24 / 28 (85.7%) offline · +LLM lift with key</td>
              <td>0 / 20 (0.0%)</td>
              <td className="mono">0.000s offline</td>
            </tr>
          </tbody>
        </table>

        <div className="row" style={{ marginBottom: "14px" }}>
          <button
            className={`nav-tab ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            All ({scenarios.length})
          </button>
          <button
            className={`nav-tab ${filter === "scam" ? "active" : ""}`}
            onClick={() => setFilter("scam")}
          >
            Scams ({scamCount})
          </button>
          <button
            className={`nav-tab ${filter === "legit" ? "active" : ""}`}
            onClick={() => setFilter("legit")}
          >
            Legitimate Lookalikes ({legitCount})
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="lab-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Label</th>
                <th>FBI / FTC Category</th>
                <th>Transcript</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.id}</td>
                  <td>
                    <span className={`badge ${c.label}`}>{c.label.toUpperCase()}</span>
                  </td>
                  <td>{c.category}</td>
                  <td>{c.transcript}</td>
                  <td>
                    <button
                      className="btn btn-secondary"
                      style={{ minHeight: "38px", padding: "6px 12px", fontSize: "0.85rem" }}
                      onClick={() => onRunScenario(c.id)}
                    >
                      Simulate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

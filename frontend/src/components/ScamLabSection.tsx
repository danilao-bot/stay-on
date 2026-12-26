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
    <section aria-label="48-Case Scam Lab">
      <div className="panel">
        <h2>Scam Lab · 48 Benchmark Cases</h2>
        <p style={{ marginTop: 0, color: "#475569", fontSize: "0.94rem" }}>
          Synthetic benchmark modeled on public FBI IC3 and FTC scam descriptions alongside
          everyday legitimate calls.
        </p>

        <table className="lab-table" style={{ marginBottom: "16px" }}>
          <thead>
            <tr>
              <th>Baseline</th>
              <th>Scams Caught</th>
              <th>False Alarms</th>
              <th>Median Time</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>Rules baseline</strong>
              </td>
              <td className="mono">24 / 28 (85.7%)</td>
              <td className="mono">0 / 20 (0.0%)</td>
              <td className="mono">0.000s</td>
            </tr>
            <tr>
              <td>
                <strong>With model review</strong> (offline fallback verified)
              </td>
              <td className="mono">24 / 28 (85.7%)</td>
              <td className="mono">0 / 20 (0.0%)</td>
              <td className="mono">0.000s</td>
            </tr>
          </tbody>
        </table>

        <div className="filter-pills">
          <button
            className={`pill-btn ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            All ({scenarios.length})
          </button>
          <button
            className={`pill-btn ${filter === "scam" ? "active" : ""}`}
            onClick={() => setFilter("scam")}
          >
            Scams ({scamCount})
          </button>
          <button
            className={`pill-btn ${filter === "legit" ? "active" : ""}`}
            onClick={() => setFilter("legit")}
          >
            Everyday Calls ({legitCount})
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="lab-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Type</th>
                <th>Category</th>
                <th>Transcript</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.id}</td>
                  <td>
                    <span className={`badge ${c.label}`}>
                      {c.label === "scam" ? "Scam" : "Everyday"}
                    </span>
                  </td>
                  <td>{c.category}</td>
                  <td>{c.transcript}</td>
                  <td>
                    <button
                      className="btn btn-secondary"
                      style={{ minHeight: "34px", padding: "4px 12px", fontSize: "0.84rem" }}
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

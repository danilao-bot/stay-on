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
    <section aria-label="Sample Calls">
      <div className="section-head" style={{ marginTop: "24px" }}>
        <h2>48 Sample Calls</h2>
        <p>
          Test calls modeled on public FBI and FTC scam warnings alongside normal everyday phone
          calls.
        </p>
      </div>

      <div className="stats-strip">
        <div className="stat-box">
          <div className="stat-val">24 / 28 (85.7%)</div>
          <div className="stat-label">Scams caught by instant rules</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">0 / 20 (0.0%)</div>
          <div className="stat-label">False alarms on normal calls</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">&lt; 1 ms</div>
          <div className="stat-label">Offline rule check speed</div>
        </div>
      </div>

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
          Normal Calls ({legitCount})
        </button>
      </div>

      <div className="case-list">
        {filtered.map((c) => (
          <div className="case-item" key={c.id}>
            <div>
              <div className="case-meta">
                <span className={`badge ${c.label}`}>
                  {c.label === "scam" ? "Scam" : "Normal Call"}
                </span>
                <strong>{c.category}</strong>
                <span className="mono">{c.id}</span>
              </div>
              <div>{c.transcript}</div>
            </div>
            <button
              className="btn btn-secondary"
              style={{ flexShrink: 0 }}
              onClick={() => onRunScenario(c.id)}
            >
              Try this call
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

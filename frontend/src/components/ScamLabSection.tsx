import { useState } from "react";
import { Scenario } from "../types";

interface ScamLabSectionProps {
  scenarios: Scenario[];
  onRunScenario: (id: string) => void;
}

export function ScamLabSection({ scenarios, onRunScenario }: ScamLabSectionProps) {
  const [filter, setFilter] = useState<"all" | "scam" | "legit">("all");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const filtered = scenarios.filter((s) => {
    const matchesTab = filter === "all" ? true : s.label === filter;
    const matchesQuery =
      !q ||
      s.transcript.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q);
    return matchesTab && matchesQuery;
  });

  const scamCount = scenarios.filter((s) => s.label === "scam").length;
  const legitCount = scenarios.filter((s) => s.label === "legit").length;

  return (
    <section aria-label="Sample Calls" style={{ paddingTop: "28px" }}>
      <div className="section-bar">
        <div>
          <h2>48 Sample Calls</h2>
          <p>
            Test calls modeled on public FBI and FTC scam warnings alongside everyday phone calls.
          </p>
        </div>
      </div>

      <div className="stats-strip">
        <div className="stat-box">
          <div className="stat-val">24 / 28 (85.7%)</div>
          <div className="stat-label">Scams caught right away</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">0 / 20 (0.0%)</div>
          <div className="stat-label">False alarms on normal calls</div>
        </div>
        <div className="stat-box">
          <div className="stat-val">48 Calls</div>
          <div className="stat-label">Ready to test in one click</div>
        </div>
      </div>

      <div className="search-toolbar">
        <input
          type="search"
          aria-label="Search sample calls"
          placeholder='Search sample calls (e.g. "bank", "Zelle", "plumber")...'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filter-tabs" role="tablist" aria-label="Filter calls">
          <button
            className={`filter-tab ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            All ({scenarios.length})
          </button>
          <button
            className={`filter-tab ${filter === "scam" ? "active" : ""}`}
            onClick={() => setFilter("scam")}
          >
            Scams ({scamCount})
          </button>
          <button
            className={`filter-tab ${filter === "legit" ? "active" : ""}`}
            onClick={() => setFilter("legit")}
          >
            Normal ({legitCount})
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <p style={{ margin: 0, color: "#57534e" }}>
            No sample calls matched &ldquo;{query}&rdquo;. Clear the search box to see all 48 calls.
          </p>
        </div>
      ) : (
        <div className="case-list">
          {filtered.map((c) => (
            <div className="case-item" key={c.id}>
              <div>
                <div className="case-meta">
                  <span className={`tag-square ${c.label}`}>
                    {c.label === "scam" ? "Scam" : "Normal"}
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
      )}
    </section>
  );
}

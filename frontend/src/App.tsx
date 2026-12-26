import { useCallback, useEffect, useRef, useState } from "react";
import { HeroLanding } from "./components/HeroLanding";
import { JudgeControlPlane } from "./components/JudgeControlPlane";
import { PhoneGuardianView } from "./components/PhoneGuardianView";
import { ScamLabSection } from "./components/ScamLabSection";
import { Scenario, Session } from "./types";

type TabMode = "home" | "cases";

export function App() {
  const initialRoom = new URLSearchParams(window.location.search).get("room") || "";
  const [tab, setTab] = useState<TabMode>("home");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("S01");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeRoom, setActiveRoom] = useState(initialRoom);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [online, setOnline] = useState(true);
  const [swapping, setSwapping] = useState(false);
  const demoRef = useRef<HTMLDivElement>(null);

  const loadScenarios = useCallback(async () => {
    try {
      const res = await fetch("/judge/scenarios");
      if (!res.ok) return;
      const data: Scenario[] = await res.json();
      setScenarios(data);
      if (data.length > 0) setSelectedScenarioId((prev) => prev || data[0].id);
    } catch {
      setOnline(false);
    }
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/sessions");
      if (!res.ok) throw new Error("poll failed");
      const list: Session[] = await res.json();
      setOnline(true);
      setSessions(list);

      const targetRoom = activeRoom || (list.length > 0 ? list[0].room : "");
      if (targetRoom) {
        if (!activeRoom) setActiveRoom(targetRoom);
        const match = list.find((s) => s.room === targetRoom);
        if (match) setActiveSession(match);
      }
    } catch {
      setOnline(false);
    }
  }, [activeRoom]);

  useEffect(() => {
    loadScenarios();
  }, [loadScenarios]);

  useEffect(() => {
    refreshData();
    const id = setInterval(refreshData, 1000);
    return () => clearInterval(id);
  }, [refreshData]);

  const handleSimulate = async (scenarioId: string, toPhone: string) => {
    const res = await fetch("/judge/simulate-scam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario_id: scenarioId, to_phone: toPhone }),
    });
    const data = await res.json();
    if (data.room) {
      setActiveRoom(data.room);
      setTab("home");
      await refreshData();
      demoRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleDeployDecoy = async () => {
    if (!activeSession) return;
    setSwapping(true);
    try {
      await fetch("/dtmf/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: activeSession.room, trigger: "sms_web" }),
      });
      await refreshData();
    } finally {
      setSwapping(false);
    }
  };

  const handleDecoyTurn = async (scammerLine: string) => {
    if (!activeSession) return;
    await fetch("/judge/decoy-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room: activeSession.room, scammer_line: scammerLine }),
    });
    await refreshData();
  };

  const handleEndCall = async () => {
    if (!activeSession) return;
    await fetch("/judge/end-call", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room: activeSession.room }),
    });
    await refreshData();
  };

  return (
    <div className="container">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            S
          </span>
          <span>StayOn</span>
        </a>

        <nav className="nav-links" aria-label="Main Menu">
          <button
            className={`nav-link ${tab === "home" ? "active" : ""}`}
            onClick={() => setTab("home")}
          >
            Live Demo
          </button>
          <button
            className={`nav-link ${tab === "cases" ? "active" : ""}`}
            onClick={() => setTab("cases")}
          >
            Sample Calls (48)
          </button>
        </nav>

        <div className={`conn-status ${online ? "" : "offline"}`} role="status">
          <span className="conn-dot" />
          {online ? "Online" : "Reconnecting"}
        </div>
      </header>

      {!initialRoom && tab === "home" && (
        <HeroLanding
          onTryDemo={() => demoRef.current?.scrollIntoView({ behavior: "smooth" })}
          onViewCases={() => setTab("cases")}
        />
      )}

      {tab === "home" ? (
        <section ref={demoRef} aria-label="Live Call Demo">
          <div className="section-head">
            <h2>Try it right here</h2>
            <p>Pick any sample call below to watch the phone screen and call notes update live.</p>
          </div>
          <main className="workspace-grid">
            <PhoneGuardianView
              session={activeSession}
              swapping={swapping}
              onDeployDecoy={handleDeployDecoy}
            />
            <JudgeControlPlane
              scenarios={scenarios}
              sessions={sessions}
              activeSession={activeSession}
              selectedScenarioId={selectedScenarioId}
              onSelectScenario={setSelectedScenarioId}
              onSelectRoom={(room) => {
                setActiveRoom(room);
                const found = sessions.find((s) => s.room === room) || null;
                setActiveSession(found);
              }}
              onSimulate={handleSimulate}
              onDecoyTurn={handleDecoyTurn}
              onEndCall={handleEndCall}
            />
          </main>
        </section>
      ) : (
        <ScamLabSection
          scenarios={scenarios}
          onRunScenario={(id) => {
            setSelectedScenarioId(id);
            handleSimulate(id, "+15550001111");
          }}
        />
      )}
    </div>
  );
}

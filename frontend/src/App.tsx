import { useCallback, useEffect, useRef, useState } from "react";
import { BrandIcon } from "./components/BrandIcon";
import { HeroLanding } from "./components/HeroLanding";
import { JudgeControlPlane } from "./components/JudgeControlPlane";
import { PhoneGuardianView } from "./components/PhoneGuardianView";
import { ScamLabSection } from "./components/ScamLabSection";
import { MicSessionHandle, startLiveMicStream } from "./micStream";
import { Scenario, Session } from "./types";

type TabMode = "home" | "cases";
type WorkspaceView = "split" | "phone";

const GITHUB_URL = "https://github.com/danilao-bot/stay-on";

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.37.5 0 5.87 0 12.5c0 5.31 3.435 9.81 8.205 11.395.6.11.82-.26.82-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22v3.293c0 .319.192.694.801.576C20.566 22.307 24 17.807 24 12.5 24 5.87 18.63.5 12 .5z" />
    </svg>
  );
}

export function App() {
  const initialRoom = new URLSearchParams(window.location.search).get("room") || "";
  const [tab, setTab] = useState<TabMode>("home");
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("split");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState("S01");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeRoom, setActiveRoom] = useState(initialRoom);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState("");
  const micRef = useRef<MicSessionHandle | null>(null);
  const demoRef = useRef<HTMLDivElement>(null);

  const loadScenarios = useCallback(async () => {
    try {
      const res = await fetch("/judge/scenarios");
      if (!res.ok) return;
      const data: Scenario[] = await res.json();
      setScenarios(data);
      if (data.length > 0) setSelectedScenarioId((prev) => prev || data[0].id);
    } catch {
      return;
    }
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const res = await fetch("/sessions");
      if (!res.ok) return;
      const list: Session[] = await res.json();
      setSessions(list);

      const targetRoom = activeRoom || (list.length > 0 ? list[0].room : "");
      if (targetRoom) {
        if (!activeRoom) setActiveRoom(targetRoom);
        const match = list.find((s) => s.room === targetRoom);
        if (match) setActiveSession(match);
      }
    } catch {
      return;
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
      setTimeout(async () => {
        await fetch("/judge/advance-call", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: data.room }),
        });
        await refreshData();
      }, 900);
    }
  };

  const handleWatchDemo = async () => {
    setWorkspaceView("split");
    setSelectedScenarioId("S01");
    await handleSimulate("S01", "+15550001111");
  };

  const handleDeployDecoy = async () => {
    if (!activeSession) return;
    setSwapping(true);
    try {
      const endpoint = activeSession.room.startsWith("LS_JUDGE_")
        ? "/judge/deploy-decoy"
        : "/dtmf/swap";
      const body = activeSession.room.startsWith("LS_JUDGE_")
        ? { room: activeSession.room }
        : { room: activeSession.room, trigger: "sms_web" };
      await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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

  const handleDeleteRoom = async (room: string) => {
    await fetch(`/sessions/${encodeURIComponent(room)}`, { method: "DELETE" });
    setActiveRoom("");
    setActiveSession(null);
    await refreshData();
  };

  const handleToggleMic = async () => {
    if (micActive) {
      micRef.current?.stop();
      micRef.current = null;
      setMicActive(false);
      return;
    }
    setMicError("");
    const room = `LS_JUDGE_MIC_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    try {
      const handle = await startLiveMicStream(room, (msg) => {
        setMicError(msg);
        setMicActive(false);
      });
      micRef.current = handle;
      setActiveRoom(room);
      setMicActive(true);
      await refreshData();
    } catch {
      setMicError("Microphone permission denied or unavailable.");
      setMicActive(false);
    }
  };

  return (
    <div className="container">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="topbar">
        <a className="brand" href="/">
          <BrandIcon size={30} />
          <span>StayOn</span>
        </a>

        <nav className="nav-links" aria-label="Main Menu">
          <button
            className={`nav-link ${tab === "home" && workspaceView === "split" ? "active" : ""}`}
            onClick={() => {
              setTab("home");
              setWorkspaceView("split");
            }}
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

        <div className="header-right">
          <a
            className="github-link"
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="StayOn on GitHub"
          >
            <GitHubIcon />
            <span>GitHub</span>
          </a>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label="Toggle navigation menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
      </header>

      <nav id="mobile-nav" className={`mobile-drawer ${menuOpen ? "open" : ""}`} aria-label="Mobile Menu">
        <button
          className={`nav-link ${tab === "home" ? "active" : ""}`}
          onClick={() => {
            setTab("home");
            setWorkspaceView("split");
            setMenuOpen(false);
          }}
        >
          Live Demo
        </button>
        <button
          className={`nav-link ${tab === "cases" ? "active" : ""}`}
          onClick={() => {
            setTab("cases");
            setMenuOpen(false);
          }}
        >
          Sample Calls (48)
        </button>
        <button
          className="nav-link"
          onClick={() => {
            setShowPrivacy(true);
            setMenuOpen(false);
          }}
        >
          Privacy &amp; Terms
        </button>
        <a className="github-link" href={GITHUB_URL} target="_blank" rel="noreferrer">
          <GitHubIcon />
          <span>GitHub Repository</span>
        </a>
      </nav>

      {!initialRoom && tab === "home" && (
        <HeroLanding onWatchDemo={handleWatchDemo} onViewCases={() => setTab("cases")} />
      )}

      {tab === "home" ? (
        <section id="main-content" ref={demoRef} aria-label="Live Call Workspace">
          <div className="section-bar">
            <div>
              <h2>Live Call Workspace</h2>
              <p>See what appears on your phone alongside the Judge Zone controls.</p>
            </div>
            <div className="mode-switch" role="group" aria-label="View Mode">
              <button
                className={`mode-btn ${workspaceView === "split" ? "active" : ""}`}
                onClick={() => setWorkspaceView("split")}
              >
                Phone + Judge Zone
              </button>
              <button
                className={`mode-btn ${workspaceView === "phone" ? "active" : ""}`}
                onClick={() => setWorkspaceView("phone")}
              >
                Phone Only
              </button>
            </div>
          </div>

          {workspaceView === "phone" ? (
            <div style={{ maxWidth: "380px", margin: "0 auto" }}>
              <PhoneGuardianView
                session={activeSession}
                swapping={swapping}
                onDeployDecoy={handleDeployDecoy}
              />
            </div>
          ) : (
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
                swapping={swapping}
                micActive={micActive}
                micError={micError}
                onSelectScenario={setSelectedScenarioId}
                onSelectRoom={(room) => {
                  setActiveRoom(room);
                  const found = sessions.find((s) => s.room === room) || null;
                  setActiveSession(found);
                }}
                onSimulate={handleSimulate}
                onToggleMic={handleToggleMic}
                onDeployDecoy={handleDeployDecoy}
                onDecoyTurn={handleDecoyTurn}
                onEndCall={handleEndCall}
                onDeleteRoom={handleDeleteRoom}
              />
            </main>
          )}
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

      <footer className="footer">
        <span>StayOn · Calm Phone Protection</span>
        <div className="footer-links">
          <button
            type="button"
            className="nav-link"
            style={{ padding: "4px 8px", fontSize: "0.88rem" }}
            onClick={() => setShowPrivacy(true)}
          >
            Privacy &amp; Terms
          </button>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            <GitHubIcon />
            <span>danilao-bot/stay-on</span>
          </a>
          <span>MIT License</span>
        </div>
      </footer>

      {showPrivacy && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Privacy and Terms">
          <div className="modal-card">
            <div className="card-head">
              <h3 className="card-title">Privacy &amp; Terms</h3>
              <button className="btn btn-secondary" onClick={() => setShowPrivacy(false)}>
                Close
              </button>
            </div>
            <p>
              <strong>Data minimization:</strong> StayOn processes live call speech solely to detect
              social-engineering pressure and extract scammer contact details. No advertising or
              analytics cookies are used.
            </p>
            <p>
              <strong>Data deletion:</strong> You can permanently delete any session transcript and
              notes at any time using the <strong>Delete Data</strong> button.
            </p>
            <p style={{ marginBottom: 0 }}>
              <strong>Terms:</strong> StayOn is an assistive call-safety tool provided under the
              MIT License. Always verify urgent financial requests directly with your bank or family.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

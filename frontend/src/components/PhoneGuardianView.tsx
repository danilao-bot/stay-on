import { Session } from "../types";

interface PhoneGuardianViewProps {
  session: Session | null;
  swapping: boolean;
  onDeployDecoy: () => void;
}

export function PhoneGuardianView({
  session,
  swapping,
  onDeployDecoy,
}: PhoneGuardianViewProps) {
  const state = session?.state;

  return (
    <aside className="phone-frame" aria-label="Caller Phone View">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div>
          <div className="phone-header">
            <strong style={{ fontSize: "1rem" }}>StayOn Guardian</strong>
            <span className="mono" style={{ fontSize: "0.78rem", color: "#475569" }}>
              {session ? session.room : "Standby"}
            </span>
          </div>

          {!session && (
            <div className="phone-card" role="status" aria-live="polite">
              <h3>Standby</h3>
              <p>
                Merge StayOn into any live call, or start a simulation on the right to see how this
                screen guides a caller under pressure.
              </p>
            </div>
          )}

          {state === "MONITORING" && (
            <div className="phone-card monitoring" role="status" aria-live="polite">
              <h3>Listening quietly</h3>
              <p>
                StayOn is on the call silently. The other person cannot hear us. You are in
                control.
              </p>
            </div>
          )}

          {state === "ALERTED" && (
            <>
              <div className="sms-note">
                <div className="sms-note-title">Text message from StayOn</div>
                StayOn noticed <strong>{session?.last_tactic.replace(/_/g, " ")}</strong>
                {session?.last_quote ? ` ("${session.last_quote}")` : ""}. Slow down—you
                don&apos;t have to act right now. Press *9 or tap below.
              </div>
              <div className="phone-card alerted" role="status" aria-live="polite">
                <h3>Pause &amp; check</h3>
                <p>
                  Nothing has been sent. You do not have to share any code or payment right now.
                </p>
              </div>
            </>
          )}

          {state === "DECOY_ACTIVE" && (
            <div className="phone-card decoy" role="status" aria-live="polite">
              <h3>Handed off · Safe to hang up</h3>
              <p>
                Nothing has been shared. StayOn&apos;s guardian is speaking with the caller and
                recording details for your summary.
              </p>
            </div>
          )}

          {state === "COMPLETED" && (
            <div className="phone-card completed" role="status" aria-live="polite">
              <h3>Call finished</h3>
              <p>
                Your call summary is ready. You can copy and share these details with your bank or
                family if needed.
              </p>
            </div>
          )}
        </div>

        <div>
          {(state === "MONITORING" || state === "ALERTED") && (
            <button className="btn btn-handoff" disabled={swapping} onClick={onDeployDecoy}>
              {swapping ? "Swapping to Decoy..." : "Hand Call to AI Decoy (*9)"}
            </button>
          )}
          {state === "DECOY_ACTIVE" && (
            <button className="btn btn-safe" style={{ width: "100%", minHeight: "56px" }} disabled>
              Handed Off · Safe to Hang Up
            </button>
          )}
          {(!session || state === "COMPLETED") && (
            <button className="btn btn-secondary" style={{ width: "100%", minHeight: "48px" }} disabled>
              {session ? "Call Finished" : "Waiting for Active Call"}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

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
    <aside className="phone-frame" aria-label="Your Phone Screen">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div>
          <div className="phone-header">
            <strong style={{ fontSize: "1rem" }}>StayOn</strong>
            <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
              {session ? "Active Call" : "Ready"}
            </span>
          </div>

          {!session && (
            <div className="phone-card" role="status" aria-live="polite">
              <h3>Ready to help</h3>
              <p>
                Pick a sample call on the right to see what appears on your phone when someone tries
                to pressure you.
              </p>
            </div>
          )}

          {state === "MONITORING" && (
            <div className="phone-card monitoring" role="status" aria-live="polite">
              <h3>Listening quietly</h3>
              <p>StayOn is on the line with you. The caller cannot hear us.</p>
            </div>
          )}

          {state === "ALERTED" && (
            <>
              <div className="sms-note">
                <div className="sms-note-title">Text from StayOn</div>
                We noticed <strong>{session?.last_tactic.replace(/_/g, " ")}</strong>
                {session?.last_quote ? ` ("${session.last_quote}")` : ""}. Slow down—you
                don&apos;t have to act right now. Press *9 or tap below.
              </div>
              <div className="phone-card alerted" role="status" aria-live="polite">
                <h3>Slow down &amp; check</h3>
                <p>Nothing has been shared. You do not need to give any code or money.</p>
              </div>
            </>
          )}

          {state === "DECOY_ACTIVE" && (
            <div className="phone-card decoy" role="status" aria-live="polite">
              <h3>You can hang up safely</h3>
              <p>
                StayOn is now talking to the caller for you and writing down their details.
              </p>
            </div>
          )}

          {state === "COMPLETED" && (
            <div className="phone-card" role="status" aria-live="polite">
              <h3>Call ended safely</h3>
              <p>Your call notes are saved and ready if you want to share them.</p>
            </div>
          )}
        </div>

        <div>
          {(state === "MONITORING" || state === "ALERTED") && (
            <button className="btn btn-handoff" disabled={swapping} onClick={onDeployDecoy}>
              {swapping ? "Taking over call..." : "Let StayOn Take Over (*9)"}
            </button>
          )}
          {state === "DECOY_ACTIVE" && (
            <button className="btn btn-safe" style={{ width: "100%", minHeight: "56px" }} disabled>
              StayOn Is Talking · Safe to Hang Up
            </button>
          )}
          {(!session || state === "COMPLETED") && (
            <button className="btn btn-secondary" style={{ width: "100%", minHeight: "48px" }} disabled>
              {session ? "Call Ended" : "Waiting for a Call"}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

import { Session } from "../types";
import { BrandIcon } from "./BrandIcon";

interface PhoneGuardianViewProps {
  session: Session | null;
  swapping: boolean;
  onDeployDecoy: () => void;
}

const CALL_STATUS_LINE: Record<string, string> = {
  MONITORING: "On call · Listening",
  ALERTED: "On call · Pause check",
  DECOY_ACTIVE: "Safe to hang up",
  COMPLETED: "Call finished",
};

export function PhoneGuardianView({
  session,
  swapping,
  onDeployDecoy,
}: PhoneGuardianViewProps) {
  const state = session?.state;

  return (
    <aside className="phone-frame" aria-label="Your Phone Screen">
      <div className="phone-screen">
        <div>
          <div className="phone-header">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <BrandIcon size={22} />
              <strong style={{ fontSize: "1.02rem" }}>StayOn</strong>
            </span>
            <span style={{ fontSize: "0.82rem", color: "#57534e", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "8px" }}>
              {(state === "MONITORING" || state === "DECOY_ACTIVE") && (
                <span className="wave-bars" style={{ color: state === "DECOY_ACTIVE" ? "#3f6254" : "#35546e" }} aria-hidden="true">
                  <span className="wave-bar" />
                  <span className="wave-bar" />
                  <span className="wave-bar" />
                  <span className="wave-bar" />
                </span>
              )}
              {state ? CALL_STATUS_LINE[state] : "Standby"}
            </span>
          </div>

          {!session && (
            <div className="phone-card fade-in" role="status" aria-live="polite">
              <h3>Ready to help</h3>
              <p>
                Choose a sample call in the Judge Zone or click Watch a Live Demo to see how this
                screen guides you during a suspicious call.
              </p>
            </div>
          )}

          {state === "MONITORING" && (
            <div className="phone-card monitoring fade-in" role="status" aria-live="polite">
              <h3>Listening quietly</h3>
              <p>StayOn is on the line with you. The caller cannot hear us.</p>
            </div>
          )}

          {state === "ALERTED" && (
            <div className="fade-in">
              <div className="sms-note">
                <div className="sms-note-title">Text from StayOn</div>
                We noticed <strong>{session?.last_tactic.replace(/_/g, " ")}</strong>
                {session?.last_quote ? ` ("${session.last_quote}")` : ""}. Slow down. You do not
                have to act right now. Press *9 or tap below.
              </div>
              <div className="phone-card alerted" role="status" aria-live="polite">
                <h3>Slow down &amp; check</h3>
                <p>Nothing has been shared. You do not need to give any code or money.</p>
              </div>
            </div>
          )}

          {state === "DECOY_ACTIVE" && (
            <div className="phone-card decoy fade-in" role="status" aria-live="polite">
              <h3>You can hang up safely</h3>
              <p>
                StayOn is now talking to the caller for you and writing down their details.
              </p>
            </div>
          )}

          {state === "COMPLETED" && (
            <div className="phone-card fade-in" role="status" aria-live="polite">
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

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
    <aside className="phone-frame" aria-label="Victim Mobile Phone Preview">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "14px",
            }}
          >
            <strong style={{ fontSize: "1.05rem" }}>StayOn Guardian</strong>
            <span className="mono" style={{ fontSize: "0.78rem", color: "#475569" }}>
              {session ? session.room : "Standby"}
            </span>
          </div>

          {!session && (
            <div className="calm-card" role="status" aria-live="polite">
              <h3>Ready to protect your next call</h3>
              <p>
                Merge StayOn into any suspicious call, or pick an FBI/FTC scenario in Judge Mode to
                preview how this screen responds in real time.
              </p>
            </div>
          )}

          {state === "MONITORING" && (
            <div className="calm-card monitoring" role="status" aria-live="polite">
              <h3>Listening quietly</h3>
              <p>
                StayOn is on the line silently. The other caller cannot hear us. You are in full
                control.
              </p>
            </div>
          )}

          {state === "ALERTED" && (
            <>
              <div className="sms-bubble" style={{ marginBottom: "12px" }}>
                <div className="sms-label">SMS from StayOn</div>
                StayOn noticed <strong>{session?.last_tactic.replace(/_/g, " ")}</strong>
                {session?.last_quote ? ` ("${session.last_quote}")` : ""}. Slow down—you
                don&apos;t have to act right now. Press *9 or tap below.
              </div>
              <div className="calm-card alerted" role="status" aria-live="polite">
                <h3>Slow down. Nothing has been sent.</h3>
                <p>
                  You do not have to share any code or payment right now. Hand this call to StayOn
                  whenever you&apos;re ready.
                </p>
              </div>
            </>
          )}

          {state === "DECOY_ACTIVE" && (
            <div className="calm-card decoy" role="status" aria-live="polite">
              <h3>You are protected. You can hang up safely.</h3>
              <p>
                Nothing has been shared. StayOn&apos;s AI decoy is now speaking with the caller and
                recording details for your summary.
              </p>
            </div>
          )}

          {state === "COMPLETED" && (
            <div className="calm-card completed" role="status" aria-live="polite">
              <h3>Call ended safely ✓</h3>
              <p>
                Your Scam Intelligence Card is ready. You can share these details with your bank or
                family if needed.
              </p>
            </div>
          )}
        </div>

        <div>
          {(state === "MONITORING" || state === "ALERTED") && (
            <button
              className="btn btn-danger"
              disabled={swapping}
              onClick={onDeployDecoy}
            >
              {swapping ? "Swapping to AI Decoy..." : "Hand Call to AI Decoy (*9)"}
            </button>
          )}
          {state === "DECOY_ACTIVE" && (
            <button className="btn btn-emerald" style={{ width: "100%", minHeight: "56px" }} disabled>
              AI Decoy Active ✓ (Safe to Hang Up)
            </button>
          )}
          {(!session || state === "COMPLETED") && (
            <button className="btn btn-secondary" style={{ width: "100%", minHeight: "52px" }} disabled>
              {session ? "Call Completed" : "Waiting for Active Call"}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

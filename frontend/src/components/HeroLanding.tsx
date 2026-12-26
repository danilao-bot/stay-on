interface HeroLandingProps {
  onTryJudgeMode: () => void;
  onOpenLab: () => void;
}

export function HeroLanding({ onTryJudgeMode, onOpenLab }: HeroLandingProps) {
  return (
    <section className="hero" aria-label="StayOn Overview">
      <span className="hero-eyebrow">Twilio Voice AI Hackathon · Track 1</span>
      <h1>A calm voice beside you before a phone scam becomes a transfer.</h1>
      <p className="hero-sub">
        Banks block payments you didn&apos;t make—they fail when a scammer pressures you on a live
        call into reading an OTP or sending money yourself. StayOn merges silently into any mobile
        call, texts calm context, and swaps in an AI decoy on <strong>*9</strong>.
      </p>

      <div className="hero-actions">
        <button className="btn btn-primary" onClick={onTryJudgeMode}>
          Try Live Judge Mode
        </button>
        <button className="btn btn-secondary" onClick={onOpenLab}>
          Inspect 48-Case FBI/FTC Scam Lab
        </button>
      </div>

      <div className="steps-grid">
        <div className="step-card">
          <div className="step-num">Step 1 · Merge Silently</div>
          <h3>Add Call → Merge</h3>
          <p>
            StayOn joins your Twilio Conference muted. Deepgram transcribes speech live while our
            deterministic rule floor + Gemini guard watches for coercion.
          </p>
        </div>
        <div className="step-card">
          <div className="step-num">Step 2 · Calm, No-Shame SMS</div>
          <h3>&ldquo;You don&apos;t have to act right now.&rdquo;</h3>
          <p>
            We quote the exact warning sign and give one clear option: press <strong>*9</strong> or
            tap your link.
          </p>
        </div>
        <div className="step-card">
          <div className="step-num">Step 3 · AI Decoy Swap</div>
          <h3>ConversationRelay Takes Over</h3>
          <p>
            You hang up safely while StayOn stalls the scammer with natural barge-in and logs
            callbacks, orgs, and payment rails.
          </p>
        </div>
      </div>
    </section>
  );
}

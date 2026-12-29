interface HeroLandingProps {
  onWatchDemo: () => void;
  onViewCases: () => void;
}

export function HeroLanding({ onWatchDemo, onViewCases }: HeroLandingProps) {
  return (
    <section className="hero" aria-label="Welcome to StayOn">
      <div className="hero-grid">
        <div>
          <span className="hero-kicker">Calm Phone Call Protection</span>
          <h1>A calm voice on the phone when someone tries to rush you.</h1>
          <p className="hero-copy">
            StayOn quietly listens to suspicious calls, texts you a gentle pause when pressure
            starts, and steps in to speak for you with one tap.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={onWatchDemo}>
              Watch a Live Demo
            </button>
            <button className="btn btn-secondary" onClick={onViewCases}>
              Browse 48 Sample Calls
            </button>
          </div>
        </div>

        <div className="hero-preview-box" aria-label="Example Alert Preview">
          <div className="preview-label">Example Phone Screen</div>
          <div className="preview-alert">
            <strong>Slow down &amp; check</strong>
            <p>
              We heard a request for a <strong>6-digit security code</strong>. Nothing has been
              shared. You do not have to act right now.
            </p>
          </div>
          <div className="preview-btn-mock">Let StayOn Take Over (*9)</div>
        </div>
      </div>

      <div className="how-grid">
        <div className="how-card">
          <div className="how-num">01</div>
          <h3>Join the call quietly</h3>
          <p>Tap Add Call and Merge on your phone. The caller never hears StayOn.</p>
        </div>
        <div className="how-card">
          <div className="how-num">02</div>
          <h3>Get a calm text</h3>
          <p>If someone demands codes, gift cards, or secrecy, we text you to slow down.</p>
        </div>
        <div className="how-card">
          <div className="how-num">03</div>
          <h3>Hand off on *9</h3>
          <p>Press *9 or tap one button. You hang up safely while StayOn keeps them busy.</p>
        </div>
      </div>
    </section>
  );
}

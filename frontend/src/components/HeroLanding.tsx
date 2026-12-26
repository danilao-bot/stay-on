interface HeroLandingProps {
  onTryDemo: () => void;
  onViewCases: () => void;
}

export function HeroLanding({ onTryDemo, onViewCases }: HeroLandingProps) {
  return (
    <section className="hero" aria-label="Welcome to StayOn">
      <div className="hero-inner">
        <span className="hero-tag">Phone Call Protection</span>
        <h1>A calm voice on the phone when someone tries to rush you.</h1>
        <p>
          StayOn quietly listens to suspicious calls, texts you a gentle pause if something sounds
          off, and steps in to talk for you with one tap.
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={onTryDemo}>
            Try a Live Call Demo
          </button>
          <button className="btn btn-secondary" onClick={onViewCases}>
            Browse 48 Sample Calls
          </button>
        </div>
      </div>

      <div className="how-grid">
        <div className="how-card">
          <span className="how-num">1</span>
          <h3>Join the call</h3>
          <p>Tap Add Call and Merge on your phone. The other caller never hears StayOn.</p>
        </div>
        <div className="how-card">
          <span className="how-num">2</span>
          <h3>Get a calm text</h3>
          <p>If someone demands codes, gift cards, or secrecy, we text you to slow down.</p>
        </div>
        <div className="how-card">
          <span className="how-num">3</span>
          <h3>Let StayOn take over</h3>
          <p>Press *9 or tap one button. You hang up safely while StayOn handles the call.</p>
        </div>
      </div>
    </section>
  );
}

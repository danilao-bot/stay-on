interface HeroLandingProps {
  onStartSimulation: () => void;
  onViewLab: () => void;
}

export function HeroLanding({ onStartSimulation, onViewLab }: HeroLandingProps) {
  return (
    <section className="hero-strip" aria-label="StayOn Overview">
      <div className="hero-top">
        <div>
          <h1>A calm voice on the line before a scam becomes a transfer.</h1>
          <p className="hero-desc">
            StayOn joins any suspicious phone call silently, texts a clear pause check when
            pressure starts, and takes over the line on <strong>*9</strong> so you can hang up
            safely.
          </p>
        </div>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={onStartSimulation}>
            Start Simulation
          </button>
          <button className="btn btn-secondary" onClick={onViewLab}>
            View Scam Lab
          </button>
        </div>
      </div>

      <div className="hero-steps">
        <span>
          <strong>1. Join silently</strong> — Merge StayOn onto your call with zero friction
        </span>
        <span>·</span>
        <span>
          <strong>2. Calm text check</strong> — Quoted warning sent with no shame
        </span>
        <span>·</span>
        <span>
          <strong>3. Hand off on *9</strong> — StayOn stalls the caller and logs details
        </span>
      </div>
    </section>
  );
}

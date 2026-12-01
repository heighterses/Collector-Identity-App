import Logo from './Logo.jsx';

/** Onboarding / add-artwork header with the gold progress line. */
const StepHeader = ({ step, total, onBack, onMenu }) => (
  <header className="os-step">
    <div className="os-step-bar">
      {onBack ? (
        <button type="button" className="os-step-back" onClick={onBack} aria-label="Back">
          <span className="os-step-arrow" aria-hidden="true">←</span><span className="os-step-back-text">Back</span>
        </button>
      ) : <span />}
      <Logo className="os-step-logo" />
      <span className="os-step-count">Step {step} of {total}</span>
      {onMenu && (
        <button type="button" className="os-menu-btn" onClick={onMenu} aria-label="Open menu">
          <span /><span />
        </button>
      )}
    </div>
    <div
      className="os-step-track"
      role="progressbar"
      aria-label="Progress"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={step}
    >
      <div className="os-step-fill" style={{ width: `${Math.min(step / total, 1) * 100}%` }} />
    </div>
  </header>
);

export default StepHeader;

import { useState } from 'react';
import { MobileMenu, StepHeader } from '../ui/index.js';

/**
 * Full-screen step layout shared by onboarding and the add-artwork flow.
 * menuItems feed the phone menu button: [{ id, label, onSelect }].
 */
const OnboardingShell = ({ step, total, onBack, menuItems = [], className = '', children, actions }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="ob">
      <StepHeader
        step={step}
        total={total}
        onBack={onBack}
        onMenu={menuItems.length ? () => setMenuOpen(true) : undefined}
      />
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={menuItems} />
      {/* key restarts the scroll position and entry state on every step */}
      <main className={`ob-main ${className}`} data-lenis-prevent key={`${total}-${step}`}>{children}</main>
      {actions && <div className="ob-actions">{actions}</div>}
    </div>
  );
};

export default OnboardingShell;

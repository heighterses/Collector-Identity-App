import { useState } from 'react';
import Logo from './Logo.jsx';
import Button from './Button.jsx';
import MobileMenu from './MobileMenu.jsx';

/**
 * Signed-out header. links: [{ id, label, onSelect }] — only pass links that
 * have somewhere to go. mobileText: 'menu' shows the word beside the menu
 * button (sign-up frame); the landing frame shows the button alone.
 */
const PublicHeader = ({ links = [], onSignIn, onBegin, onHome, mobileText }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const allLinks = [...links, { id: 'sign-in', label: 'Sign In', onSelect: onSignIn }];

  return (
    <header className="os-header os-header--public">
      <div className="os-header-inner">
        <Logo onClick={onHome} />

        <nav className="os-header-end os-desktop" aria-label="Main">
          {allLinks.map((link) => (
            <button key={link.id} type="button" className="os-public-link" onClick={link.onSelect}>
              {link.label}
            </button>
          ))}
          <Button size="sm" onClick={onBegin}>Begin your identity</Button>
        </nav>

        <div className="os-header-end os-mobile">
          {mobileText === 'menu' && <span className="os-header-section" aria-hidden="true">Menu</span>}
          <button
            type="button"
            className="os-menu-btn"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
          >
            <span /><span />
          </button>
        </div>
      </div>

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={allLinks}>
        <Button block onClick={() => { setMenuOpen(false); onBegin(); }}>Begin your identity</Button>
        <div className="os-menu-foot">
          <span className="os-menu-tagline">Art → Reflection → Identity</span>
          <span>© {new Date().getFullYear()} OSCILL</span>
        </div>
      </MobileMenu>
    </header>
  );
};

export default PublicHeader;

import { Fragment } from 'react';
import Logo from './Logo.jsx';
import wordmarkGold from '../../assets/Wordmark Gold.svg';
import { scrollToSection } from '../../utils/lenis.js';

/**
 * Compact footer by default. `wordmark` gives the landing treatment: link row,
 * very large faded wordmark, then the base line.
 * links: [{ id, label, href, onSelect }] — a link without href/onSelect renders as text.
 */
const Footer = ({ links, wordmark = false }) => (
  <footer className={`os-footer${wordmark ? ' os-footer--wordmark' : ''}`}>
    {links?.length > 0 && (
      <nav className="os-footer-links" aria-label="Footer">
        {links.map((link, i) => (
          <Fragment key={link.id}>
            {i > 0 && <span className="os-footer-dash" aria-hidden="true" />}
            {link.href ? (
              <a
                href={link.href}
                className="os-footer-link"
                onClick={(e) => {
                  if (link.onSelect) {
                    e.preventDefault();
                    link.onSelect();
                  } else if (link.href.startsWith('#')) {
                    const el = document.getElementById(link.href.slice(1));
                    if (el) {
                      e.preventDefault();
                      scrollToSection(el);
                    }
                  }
                }}
              >
                {link.label}
              </a>
            ) : link.onSelect ? (
              <button type="button" className="os-footer-link" onClick={link.onSelect}>{link.label}</button>
            ) : (
              <span className="os-footer-link os-footer-link--idle">{link.label}</span>
            )}
          </Fragment>
        ))}
      </nav>
    )}
    {wordmark && (
      <img
        className="os-footer-wordmark"
        src={wordmarkGold}
        alt=""
        aria-hidden="true"
      />
    )}
    <div className="os-footer-base">
      {!wordmark && <Logo />}
      <span className="os-footer-copy">© {new Date().getFullYear()} OSCILL</span>
      <span className="os-footer-tagline">Art → Reflection → Identity, in progress</span>
      {wordmark && <span className="os-footer-name">OSCILL</span>}
    </div>
  </footer>
);

export default Footer;

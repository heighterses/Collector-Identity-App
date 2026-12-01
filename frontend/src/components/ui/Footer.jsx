import Logo from './Logo.jsx';

/**
 * Compact footer. Pass `links` ([{ id, label, onSelect }]) for the link row
 * shown on the landing and returning-home frames.
 * TODO: the large faded wordmark on those frames needs the logo SVG.
 */
const Footer = ({ links }) => (
  <footer className="os-footer">
    {links?.length > 0 && (
      <nav className="os-footer-links" aria-label="Footer">
        {links.map((link) => (
          <button key={link.id} type="button" className="os-public-link" onClick={link.onSelect}>
            {link.label}
          </button>
        ))}
      </nav>
    )}
    <div className="os-footer-base">
      <Logo />
      <span>Art → Reflection → Identity, in progress</span>
      <span>© {new Date().getFullYear()} OSCILL</span>
    </div>
  </footer>
);

export default Footer;

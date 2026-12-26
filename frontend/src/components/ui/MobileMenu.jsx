import { useEffect, useRef } from 'react';
import Logo from './Logo.jsx';

/**
 * Full-screen menu used by both headers.
 * items: [{ id, label, onSelect, active }]
 * `children` renders under the list (calls to action, account links).
 */
const MobileMenu = ({ open, onClose, items, children, ariaLabel = 'Menu' }) => {
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') { onCloseRef.current(); return; }
      if (e.key !== 'Tab') return;
      // Keep keyboard focus inside the open menu.
      const focusable = panelRef.current?.querySelectorAll('button:not(:disabled), a[href]');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    // Close if the window grows past the mobile breakpoint.
    const wide = window.matchMedia('(min-width: 901px)');
    const onWide = (e) => { if (e.matches) onCloseRef.current(); };

    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="os-menu" data-lenis-prevent role="dialog" aria-modal="true" aria-label={ariaLabel} ref={panelRef}>
      <div className="os-menu-top">
        <Logo />
        <button type="button" className="os-menu-close" onClick={onClose} aria-label="Close menu" ref={closeRef}>
          ×
        </button>
      </div>
      <nav className="os-menu-list">
        {items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            className={`os-menu-item${item.active ? ' os-menu-item--active' : ''}`}
            aria-current={item.active ? 'page' : undefined}
            data-nav={item.id}
            onClick={() => { onClose(); item.onSelect(); }}
          >
            <span className="os-menu-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <span className="os-menu-text">{item.label}</span>
            <span className="os-menu-arrow" aria-hidden="true">↗</span>
          </button>
        ))}
      </nav>
      {children && <div className="os-menu-extra">{children}</div>}
    </div>
  );
};

export default MobileMenu;

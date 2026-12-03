import { useEffect, useRef, useState } from 'react';
import Logo from './Logo.jsx';
import Button from './Button.jsx';
import MobileMenu from './MobileMenu.jsx';

const Avatar = ({ user }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [user?.avatar_url]);
  return (
    <span className="os-avatar" aria-hidden="true">
      {user?.avatar_url && !failed
        ? <img src={user.avatar_url} alt="" onError={() => setFailed(true)} />
        : (user?.name?.charAt(0).toUpperCase() || 'U')}
    </span>
  );
};

/**
 * Signed-in top navigation.
 * navItems / accountItems: [{ id, label, active }]
 */
const AppHeader = ({
  user, navItems, accountItems, accountActive, sectionName,
  onNavigate, onLogout, onHome, onAdd, addActive,
}) => {
  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef(null);
  const accountButtonRef = useRef(null);

  useEffect(() => {
    if (!accountOpen) return undefined;
    const onPointer = (e) => {
      if (!accountRef.current?.contains(e.target)) setAccountOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setAccountOpen(false);
      accountButtonRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen]);

  const userBlock = (
    <div className="os-account-user">
      <Avatar user={user} />
      <div>
        <div className="os-account-name">{user?.name || 'User'}</div>
        <div className="os-account-role">{user?.user_role || 'Collector'}</div>
      </div>
    </div>
  );

  const hasAccountMenu = accountItems.length > 0;

  const menuItems = [
    ...navItems,
    ...(hasAccountMenu
      ? accountItems
      : [{ id: 'profile', label: 'Profile / Account', active: accountActive }]),
  ].map((item) => ({
    ...item,
    onSelect: () => onNavigate(item.id),
  }));

  return (
    <header className="os-header">
      <div className="os-header-inner">
        <Logo onClick={onHome} />

        <nav className="os-nav os-desktop" aria-label="Main">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              data-nav={item.id}
              className={`os-nav-link${item.active ? ' os-nav-link--active' : ''}`}
              aria-current={item.active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="os-header-end os-desktop">
          {hasAccountMenu ? (
            <div className="os-account" ref={accountRef}>
              <button
                ref={accountButtonRef}
                type="button"
                data-nav="profile"
                className={`os-nav-link${accountActive ? ' os-nav-link--active' : ''}`}
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((o) => !o)}
              >
                Profile / Account
              </button>
              {accountOpen && (
                <div className="os-account-panel">
                  {userBlock}
                  {accountItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`os-account-item${item.active ? ' os-account-item--active' : ''}`}
                      aria-current={item.active ? 'page' : undefined}
                      onClick={() => { setAccountOpen(false); onNavigate(item.id); }}
                    >
                      {item.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="os-account-item os-account-item--logout"
                    onClick={() => { setAccountOpen(false); onLogout(); }}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-nav="profile"
              className={`os-nav-link${accountActive ? ' os-nav-link--active' : ''}`}
              aria-current={accountActive ? 'page' : undefined}
              onClick={() => onNavigate('profile')}
            >
              Profile / Account
            </button>
          )}
          <Button size="sm" data-nav="add-artwork" aria-current={addActive ? 'page' : undefined} onClick={onAdd}>
            <span aria-hidden="true">+ </span>Add artwork
          </Button>
        </div>

        <div className="os-header-end os-mobile">
          <span className="os-header-section">{sectionName}</span>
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

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={menuItems}>
        {userBlock}
        <Button block onClick={() => { setMenuOpen(false); onAdd(); }}>
          <span aria-hidden="true">+ </span>Add artwork
        </Button>
        <Button block variant="outline" onClick={() => { setMenuOpen(false); onLogout(); }}>
          Log out
        </Button>
      </MobileMenu>
    </header>
  );
};

export default AppHeader;

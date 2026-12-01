import { AppHeader } from './ui/index.js';

// kicker and title head each page body until the page is rebuilt with its own;
// section is the short name shown in the mobile header.
const PAGE_META = {
  dashboard:    { kicker: 'Overview',       title: 'Your Identity',     section: 'Home' },
  'add-artwork':{ kicker: 'Collection',     title: 'Add Artwork',       section: 'Add artwork' },
  'my-artwork': { kicker: 'Collection',     title: 'My Artwork',        section: 'Artwork' },
  reflections:  { kicker: 'Interpretation', title: 'Reflections',       section: 'Reflections' },
  reflection:   { kicker: 'Interpretation', title: 'Reflections',       section: 'Reflections' },
  identity:     { kicker: 'Analysis',       title: 'Identity Analysis', section: 'Identity' },
  chat:         { kicker: 'Interpretation', title: 'Chat',              section: 'Chat' },
  profile:      { kicker: 'Account',        title: 'Profile',           section: 'Profile' },
  settings:     { kicker: 'Account',        title: 'Settings',          section: 'Settings' },
};

// Pages that fill the whole area under the header.
const FULL_BLEED_PAGES = new Set(['chat']);

const Layout = ({ children, currentUser, onLogout, currentPage, onNavigate, userArtwork }) => {
  const meta = PAGE_META[currentPage] || PAGE_META.dashboard;
  const isFullBleed = FULL_BLEED_PAGES.has(currentPage);
  const isCurrent = (...pages) => pages.includes(currentPage);

  const navItems = [
    { id: 'dashboard', label: 'Home', active: isCurrent('dashboard') },
    { id: 'my-artwork', label: 'Artwork', active: isCurrent('my-artwork') },
    ...(userArtwork ? [{ id: 'identity', label: 'Identity', active: isCurrent('identity') }] : []),
    { id: 'chat', label: 'Chat', active: isCurrent('chat') },
  ];

  // Pages the design draws no top-level link for.
  const accountItems = [
    { id: 'profile', label: 'Profile', active: isCurrent('profile') },
    { id: 'settings', label: 'Settings', active: isCurrent('settings') },
    { id: 'reflections', label: 'Reflections', active: isCurrent('reflections', 'reflection') },
  ];

  return (
    <div className="app-layout">
      <AppHeader
        user={currentUser}
        navItems={navItems}
        accountItems={accountItems}
        accountActive={accountItems.some((item) => item.active)}
        sectionName={meta.section}
        addActive={isCurrent('add-artwork')}
        onNavigate={onNavigate}
        onHome={() => onNavigate('dashboard')}
        onAdd={() => onNavigate('add-artwork')}
        onLogout={onLogout}
      />

      <main className={`app-content${isFullBleed ? ' app-content--full' : ''}`}>
        <div className="content-wrapper">
          {!isFullBleed && (
            <div className="os-page-head">
              <p className="os-page-kicker">{meta.kicker}</p>
              <h1 className="os-page-title">{meta.title}</h1>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;

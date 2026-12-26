import { AppHeader, Footer } from './ui/index.js';

const PROFILE_PAGES = new Set([
  'profile',
  'profile-account',
  'profile-preferences',
  'profile-privacy',
  'profile-ai',
]);

const ARCHIVES_PAGES = new Set([
  'archives',
  'archives-collections',
  'archives-timeline',
  'archives-compare',
  'archives-reflections',
]);

// kicker and title head each page body until the page is rebuilt with its own;
// section is the short name shown in the mobile header.
const PAGE_META = {
  dashboard:              { kicker: 'Overview',       title: 'Your Identity',     section: 'Home' },
  'my-artwork':           { kicker: 'Collection',     title: 'Artworks',          section: 'Artworks' },
  artwork:                { kicker: 'Collection',     title: 'Artwork',           section: 'Artworks' },
  'artwork-reflection':   { kicker: 'Collection',     title: 'Reflection',        section: 'Artworks' },
  archives:               { kicker: 'Archives',       title: 'Collections',       section: 'Archives' },
  'archives-collections': { kicker: 'Archives',       title: 'Collections',       section: 'Archives' },
  'archives-timeline':    { kicker: 'Archives',       title: 'Timeline',          section: 'Archives' },
  'archives-compare':     { kicker: 'Archives',       title: 'Compare',           section: 'Archives' },
  'archives-reflections': { kicker: 'Archives',       title: 'Reflections',       section: 'Archives' },
  identity:               { kicker: 'Analysis',       title: 'Identity Analysis', section: 'Identity' },
  'identity-history':     { kicker: 'Analysis',       title: 'Identity History',  section: 'Identity' },
  'identity-trait':       { kicker: 'Analysis',       title: 'Trait Detail',      section: 'Identity' },
  chat:                   { kicker: 'Interpretation', title: 'Chat',              section: 'Chat' },
  profile:                { kicker: 'Account',        title: 'Profile',           section: 'Profile' },
  'profile-account':      { kicker: 'Account',        title: 'Account',           section: 'Profile' },
  'profile-preferences':  { kicker: 'Account',        title: 'Preferences',       section: 'Profile' },
  'profile-privacy':      { kicker: 'Account',        title: 'Privacy',           section: 'Profile' },
  'profile-ai':           { kicker: 'Account',        title: 'AI / Data',         section: 'Profile' },
  'not-found':            { kicker: '404',            title: 'Not Found',         section: 'Home' },
};

// Rebuilt pages draw their own headings and end with the footer.
const REBUILT_PAGES = new Set(['dashboard', 'my-artwork', 'artwork', 'artwork-reflection', 'identity', 'identity-history', 'identity-trait', 'not-found', ...ARCHIVES_PAGES, ...PROFILE_PAGES]);
// Pages styled with the OSCILL shell (Chat has no footer).
const OS_PAGES = new Set(['chat', ...REBUILT_PAGES]);
// Pages that fill the whole area under the header.
const FULL_BLEED_PAGES = new Set(['chat', ...REBUILT_PAGES]);

const Layout = ({ children, currentUser, onLogout, currentPage, onNavigate, userArtwork }) => {
  const meta = PAGE_META[currentPage] || PAGE_META.dashboard;
  const isFullBleed = FULL_BLEED_PAGES.has(currentPage);
  const isRebuilt = REBUILT_PAGES.has(currentPage);
  const isOsPage = OS_PAGES.has(currentPage);
  const isProfilePage = PROFILE_PAGES.has(currentPage);
  const isCurrent = (...pages) => pages.includes(currentPage);

  const navItems = [
    { id: 'dashboard', label: 'Home', active: isCurrent('dashboard') },
    { id: 'my-artwork', label: 'Artworks', active: isCurrent('my-artwork', 'artwork', 'artwork-reflection') },
    ...(userArtwork ? [{ id: 'identity', label: 'Identity', active: isCurrent('identity', 'identity-history', 'identity-trait') }] : []),
    { id: 'chat', label: 'Chat', active: isCurrent('chat') },
    { id: 'archives', label: 'Archives', active: ARCHIVES_PAGES.has(currentPage) },
  ];

  return (
    <div className={`app-layout${isOsPage ? ' os-page' : ''}${currentPage === 'chat' ? ' app-layout--chat' : ''}`}>
      <AppHeader
        user={currentUser}
        navItems={navItems}
        accountItems={[]}
        accountActive={isProfilePage}
        sectionName={meta.section}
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
      {isRebuilt && <Footer />}
    </div>
  );
};

export default Layout;

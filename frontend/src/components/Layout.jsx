import { AppHeader, Footer } from './ui/index.js';

const PROFILE_PAGES = new Set([
  'profile',
  'profile-account',
  'profile-preferences',
  'profile-privacy',
  'profile-ai',
  'profile-collections',
  'profile-timeline',
  'profile-compare',
  'profile-reflections',
]);

// kicker and title head each page body until the page is rebuilt with its own;
// section is the short name shown in the mobile header.
const PAGE_META = {
  dashboard:             { kicker: 'Overview',       title: 'Your Identity',     section: 'Home' },
  'my-artwork':          { kicker: 'Collection',     title: 'My Artwork',        section: 'Artwork' },
  artwork:               { kicker: 'Collection',     title: 'Artwork',           section: 'Artwork' },
  'artwork-reflection':  { kicker: 'Collection',     title: 'Reflection',        section: 'Artwork' },
  identity:              { kicker: 'Analysis',       title: 'Identity Analysis', section: 'Identity' },
  'identity-history':    { kicker: 'Analysis',       title: 'Identity History',  section: 'Identity' },
  'identity-trait':      { kicker: 'Analysis',       title: 'Trait Detail',      section: 'Identity' },
  chat:                  { kicker: 'Interpretation', title: 'Chat',              section: 'Chat' },
  profile:               { kicker: 'Account',        title: 'Profile',           section: 'Profile' },
  'profile-account':     { kicker: 'Account',        title: 'Account',           section: 'Profile' },
  'profile-preferences': { kicker: 'Account',        title: 'Preferences',       section: 'Profile' },
  'profile-privacy':     { kicker: 'Account',        title: 'Privacy',           section: 'Profile' },
  'profile-ai':          { kicker: 'Account',        title: 'AI / Data',         section: 'Profile' },
  'profile-collections': { kicker: 'Archive',        title: 'Collections',       section: 'Profile' },
  'profile-timeline':    { kicker: 'Archive',        title: 'Timeline',          section: 'Profile' },
  'profile-compare':     { kicker: 'Archive',        title: 'Compare',           section: 'Profile' },
  'profile-reflections': { kicker: 'Archive',        title: 'Reflections',       section: 'Profile' },
  'not-found':           { kicker: '404',            title: 'Not Found',         section: 'Home' },
};

// Rebuilt pages draw their own headings and end with the footer.
const REBUILT_PAGES = new Set(['dashboard', 'my-artwork', 'artwork', 'artwork-reflection', 'identity', 'identity-history', 'identity-trait', 'not-found', ...PROFILE_PAGES]);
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
    { id: 'my-artwork', label: 'Artwork', active: isCurrent('my-artwork', 'artwork', 'artwork-reflection') },
    ...(userArtwork ? [{ id: 'identity', label: 'Identity', active: isCurrent('identity', 'identity-history', 'identity-trait') }] : []),
    { id: 'chat', label: 'Chat', active: isCurrent('chat') },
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

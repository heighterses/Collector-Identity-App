import { useState, useEffect, useCallback } from 'react';
import { auth, artwork, reflection } from './api.js';
import { applyTheme, getSavedTheme } from './utils/theme.js';
import { scrollToTop, useLenisSmoothScroll } from './utils/lenis.js';

import LandingPage from './components/LandingPage.jsx';
import AddArtworkFlow from './components/onboarding/AddArtworkFlow.jsx';
import OnboardingFlow from './components/onboarding/OnboardingFlow.jsx';
import { clearProgress, needsOnboarding } from './components/onboarding/progress.js';
import Layout from './components/Layout.jsx';
import { Button, OscillLoader } from './components/ui/index.js';
import HomePage from './pages/HomePage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import ArchivesPage from './pages/ArchivesPage.jsx';
import ArtworkDetailPage from './pages/ArtworkDetailPage.jsx';
import ArtworkReflectionPage from './pages/ArtworkReflectionPage.jsx';
import Profile from './pages/Profile.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import IdentityPage from './pages/IdentityPage.jsx';
import IdentityHistoryPage from './pages/IdentityHistoryPage.jsx';
import TraitDetailPage from './pages/TraitDetailPage.jsx';
import ChatPage from './pages/ChatPage.jsx';

// ── URL <-> page-id mapping ───────────────────────────────────────────────
// The app has no server-side routes — this just keeps the browser URL (and
// therefore a page refresh / direct link) in sync with which page is shown,
// using the History API directly rather than pulling in a router for a
// single centralized nav function.
const PAGE_PATHS = {
  dashboard:              '/dashboard',
  'add-artwork':          '/add-artwork',
  'my-artwork':           '/artworks',
  archives:               '/archives',
  'archives-collections': '/archives/collections',
  'archives-timeline':    '/archives/timeline',
  'archives-compare':     '/archives/compare',
  'archives-reflections': '/archives/reflections',  // /archives/reflections[/<id>]
  artwork:                '/artwork',               // /artwork/<id>
  'artwork-reflection':   '/artwork',               // /artwork/<id>/reflection
  profile:                '/profile',
  'profile-account':      '/profile/account',
  'profile-preferences':  '/profile/preferences',
  'profile-privacy':      '/profile/privacy',
  'profile-ai':           '/profile/ai-data',
  identity:               '/identity',
  'identity-history':     '/identity/history',
  'identity-trait':       '/identity/trait',        // /identity/trait/<slug>
  chat:                   '/chat',
};

const PROFILE_SUBROUTES = {
  account:     'profile-account',
  preferences: 'profile-preferences',
  privacy:     'profile-privacy',
  'ai-data':   'profile-ai',
};

const ARCHIVES_SUBROUTES = {
  collections: 'archives',
  timeline:    'archives-timeline',
  compare:     'archives-compare',
  reflections: 'archives-reflections',
};

const canonicalPageId = (pageId) => {
  if (pageId === 'settings') return 'profile-account';
  if (pageId === 'artworks') return 'my-artwork';
  if (pageId === 'profile-collections' || pageId === 'collections' || pageId === 'archives-collections') return 'archives';
  if (pageId === 'profile-timeline' || pageId === 'timeline') return 'archives-timeline';
  if (pageId === 'profile-compare' || pageId === 'compare') return 'archives-compare';
  if (pageId === 'profile-reflections' || pageId === 'reflections' || pageId === 'reflection') return 'archives-reflections';
  return pageId;
};

const pathForPage = (pageId, artworkId) => {
  const id = canonicalPageId(pageId);
  const base = PAGE_PATHS[id] || '/dashboard';
  if (id === 'artwork' || id === 'artwork-reflection') {
    if (!artworkId) return PAGE_PATHS['my-artwork'];
    return `${base}/${artworkId}${id === 'artwork-reflection' ? '/reflection' : ''}`;
  }
  if (id === 'identity-trait') {
    if (!artworkId) return PAGE_PATHS.identity;
    return `${base}/${encodeURIComponent(artworkId)}`;
  }
  if (id === 'archives-reflections' && artworkId) {
    return `${base}/${artworkId}`;
  }
  return base;
};

const pageFromPath = (pathname) => {
  const [first, second, third] = pathname.split('/').filter(Boolean);
  if (first === 'archives') {
    if (!second) return { page: 'archives', artworkId: null };
    const sub = ARCHIVES_SUBROUTES[second];
    if (!sub) return { page: 'archives', artworkId: null };
    return { page: sub, artworkId: sub === 'archives-reflections' ? (third || null) : null };
  }
  if (first === 'artworks' || first === 'my-artwork') {
    return { page: 'my-artwork', artworkId: null };
  }
  if (first === 'artwork') {
    if (!second) return { page: 'my-artwork', artworkId: null };
    return { page: third === 'reflection' ? 'artwork-reflection' : 'artwork', artworkId: second };
  }
  if (first === 'profile') {
    if (!second) return { page: 'profile', artworkId: null };
    const archived = ARCHIVES_SUBROUTES[second];
    if (archived) {
      return { page: archived, artworkId: archived === 'archives-reflections' ? (third || null) : null };
    }
    const sub = PROFILE_SUBROUTES[second];
    if (!sub) return { page: 'profile', artworkId: null };
    return { page: sub, artworkId: null };
  }
  if (first === 'identity') {
    if (second === 'history') return { page: 'identity-history', artworkId: null };
    if (second === 'trait' && third) return { page: 'identity-trait', artworkId: decodeURIComponent(third) };
    return { page: 'identity', artworkId: second || null };
  }
  if (first === 'settings') return { page: 'profile-account', artworkId: null };
  if (first === 'reflections') return { page: 'archives-reflections', artworkId: second || null };
  const knownPages = new Set(Object.keys(PAGE_PATHS));
  if (!first) return { page: 'dashboard', artworkId: null };
  if (!knownPages.has(first)) return { page: 'not-found', artworkId: null };
  return { page: first, artworkId: second || null };
};

const FONT_READY_TIMEOUT_MS = 1200;

const waitForFonts = () => {
  if (typeof document === 'undefined' || !document.fonts?.ready) {
    return Promise.resolve();
  }
  let timerId;
  const timeout = new Promise((resolve) => {
    timerId = setTimeout(resolve, FONT_READY_TIMEOUT_MS);
  });
  const activateFaces = typeof document.fonts.load === 'function'
    ? Promise.allSettled([
        document.fonts.load("100 16px 'IvyPresto Display'"),
        document.fonts.load("100 italic 16px 'IvyPresto Display'"),
        document.fonts.load("300 16px 'PP Neue Montreal'"),
        document.fonts.load("400 16px 'PP Neue Montreal'"),
      ])
    : Promise.resolve();
  const fontsReady = activateFaces.then(() => document.fonts.ready).catch(() => {});
  return Promise.race([fontsReady, timeout]).finally(() => {
    clearTimeout(timerId);
  });
};

const App = () => {
  useLenisSmoothScroll();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  // ── Single source of truth ──────────────────────────────────
  const [userArtworks, setUserArtworks] = useState([]);   // all artworks
  const [currentUser, setCurrentUser] = useState(null);
  // Decided when the account loads, and held until the flow is finished.
  const [onboarding, setOnboarding] = useState(false);

  // Navigation — initial page/artwork restored from the current URL so a
  // full page refresh (or a direct link) lands on the right page instead
  // of always falling back to the dashboard.
  const initialRoute = pageFromPath(window.location.pathname);
  const [currentPage, setCurrentPage] = useState(initialRoute.page);
  const [selectedArtworkId, setSelectedArtworkId] = useState(initialRoute.artworkId); // for per-artwork pages
  const [showResetPassword, setShowResetPassword] = useState(false);
  // Set only by "Discuss this artwork"; the Chat nav link opens its default.
  const [chatArtworkId, setChatArtworkId] = useState(null);
  const [chatInitialPrompt, setChatInitialPrompt] = useState(null);

  // Derived helpers
  const latestArtwork = userArtworks[0] || null;
  const hasArtwork = userArtworks.length > 0;

  // ── Poll while any artwork is still processing ───────────
  useEffect(() => {
    const hasProcessing = userArtworks.some(a => a.status === 'processing');
    if (!hasProcessing || !isAuthenticated) return;

    const interval = setInterval(async () => {
      try {
        const res = await artwork.getMine();
        const updated = res.artworks || [];
        setUserArtworks(updated);
        // Stop polling once all are done
        if (!updated.some(a => a.status === 'processing')) {
          clearInterval(interval);
        }
      } catch {
        // silent — keep polling
      }
    }, 4000); // every 4 seconds

    return () => clearInterval(interval);
  }, [userArtworks, isAuthenticated]);

  useEffect(() => {
    // Restore saved theme before anything renders
    applyTheme(getSavedTheme());

    const urlParams = new URLSearchParams(window.location.search);
    const resetToken = urlParams.get('token');
    if (resetToken) {
      setShowResetPassword(true);
      waitForFonts().finally(() => setLoading(false));
      return;
    }
    checkAuthAndLoad();
  }, []);

  // Keep currentPage/selectedArtworkId in sync with browser back/forward
  // and normalize legacy archive URLs (/artworks, /my-artwork, /profile/collections, etc.).
  useEffect(() => {
    if (isAuthenticated && initialRoute.page !== 'not-found') {
      const canonical = pathForPage(initialRoute.page, initialRoute.artworkId);
      if (window.location.pathname !== '/' && window.location.pathname !== canonical) {
        window.history.replaceState(window.history.state, '', canonical);
      }
    }
    const onPopState = () => {
      if (isAuthenticated && window.location.pathname === '/') {
        window.history.replaceState(window.history.state, '', '/dashboard');
      }
      const { page, artworkId } = pageFromPath(window.location.pathname);
      setCurrentPage(page);
      setSelectedArtworkId(artworkId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isAuthenticated]);

  // ── Load everything from the server ─────────────────────────
  const checkAuthAndLoad = async () => {
    setLoading(true);
    const fontsReady = waitForFonts();
    const token = localStorage.getItem('authToken');

    if (!token) {
      resetState();
      await fontsReady;
      setLoading(false);
      return;
    }

    try {
      const profileData = await auth.getProfile();
      let loadedArtworks = [];
      try {
        const artworksResponse = await artwork.getMine();
        loadedArtworks = artworksResponse.artworks || [];
      } catch {
        loadedArtworks = [];
      }
      setIsAuthenticated(true);
      setCurrentUser(profileData.user);
      setUserArtworks(loadedArtworks);
      setOnboarding(needsOnboarding(profileData.user, loadedArtworks));
    } catch {
      auth.logout();
      resetState();
    } finally {
      await fontsReady;
      setLoading(false);
    }
  };

  const resetState = () => {
    setIsAuthenticated(false);
    setCurrentUser(null);
    setUserArtworks([]);
    setOnboarding(false);
  };

  // Single funnel for every page change: updates the state React renders
  // from AND pushes a matching URL, so the two can never drift apart.
  const navigateTo = (pageId, artworkId = null, initialPrompt = null) => {
    const id = canonicalPageId(pageId);
    setCurrentPage(id);
    setSelectedArtworkId(artworkId || null);
    setChatArtworkId(id === 'chat' ? artworkId : null);
    setChatInitialPrompt(id === 'chat' ? initialPrompt : null);
    const nextDepth = (window.history.state?.oscillDepth || 0) + 1;
    window.history.pushState({ page: id, artworkId, oscillDepth: nextDepth }, '', pathForPage(id, artworkId));
    scrollToTop({ immediate: true });
  };

  // ── Event handlers ───────────────────────────────────────────
  const handleAuthSuccess = async () => {
    await checkAuthAndLoad();
  };

  // Used when artwork is added from chat or the add-artwork steps: refetches
  // the artwork list without checkAuthAndLoad's global loading flag, which
  // would otherwise flash a full-page spinner and lose the user's place.
  const handleArtworkAddedInPlace = useCallback(async () => {
    try {
      const res = await artwork.getMine();
      setUserArtworks(res.artworks || []);
    } catch {
      // silent — the existing processing-poll effect will retry
    }
  }, []);

  // The reflection is ready, or the user moved on: open its short reading,
  // falling back to the archive if no artwork id was supplied.
  const handleArtworkFlowDone = async (artworkId) => {
    await handleArtworkAddedInPlace();
    const targetId = (typeof artworkId === 'string' || typeof artworkId === 'number') ? String(artworkId) : '';
    if (targetId) {
      navigateTo('artwork-reflection', targetId);
    } else {
      navigateTo('my-artwork');
    }
  };

  const finishOnboarding = async (pageId, targetArtworkId = null) => {
    clearProgress(currentUser.id);
    await handleArtworkAddedInPlace();
    setOnboarding(false);
    navigateTo(pageId, targetArtworkId);
  };

  const handleOnboardingBack = () => {
    if (!hasArtwork) {
      auth.logout();
      resetState();
      setCurrentPage('dashboard');
      setSelectedArtworkId(null);
      window.history.pushState({ publicView: 'landing' }, '', '/');
      scrollToTop({ immediate: true });
      return;
    }
    if (currentUser?.id) clearProgress(currentUser.id);
    setOnboarding(false);
    if ((window.history.state?.oscillDepth || 0) > 0) {
      window.history.go(-1);
    } else {
      navigateTo('dashboard');
    }
  };

  const handleArtworkDeleted = async () => {
    await checkAuthAndLoad();
    navigateTo('my-artwork');
  };

  const handleLogout = () => {
    auth.logout();
    resetState();
    setCurrentPage('dashboard');
    setSelectedArtworkId(null);
    window.history.pushState({ publicView: 'landing' }, '', '/');
    scrollToTop({ immediate: true });
  };

  // Navigation accepts an optional artworkId/slug and optional chat prompt
  const handleNavigation = (pageId, artworkId = null, initialPrompt = null) => {
    navigateTo(pageId, artworkId, initialPrompt);
  };

  // ── Page rendering ───────────────────────────────────────────
  const renderPageContent = () => {
    switch (currentPage) {
      case 'dashboard':
        return (
          <HomePage
            currentUser={currentUser}
            artworks={userArtworks}
            onNavigate={handleNavigation}
          />
        );

      case 'my-artwork':
        return (
          <LibraryPage
            artworks={userArtworks}
            currentUser={currentUser}
            onNavigate={handleNavigation}
          />
        );

      case 'archives':
      case 'archives-collections':
      case 'archives-timeline':
      case 'archives-compare':
      case 'archives-reflections':
        return (
          <ArchivesPage
            section={currentPage}
            artworks={userArtworks}
            currentUser={currentUser}
            initialArtworkId={selectedArtworkId}
            onNavigate={handleNavigation}
          />
        );

      case 'artwork':
        return (
          <ArtworkDetailPage
            key={selectedArtworkId}
            artworks={userArtworks}
            artworkId={selectedArtworkId}
            currentUser={currentUser}
            onNavigate={handleNavigation}
            onDeleted={handleArtworkDeleted}
          />
        );

      case 'artwork-reflection':
        return (
          <ArtworkReflectionPage
            key={selectedArtworkId}
            artworks={userArtworks}
            artworkId={selectedArtworkId}
            onNavigate={handleNavigation}
          />
        );

      case 'profile':
      case 'profile-account':
      case 'profile-preferences':
      case 'profile-privacy':
      case 'profile-ai':
        return (
          <Profile
            section={currentPage}
            currentUser={currentUser}
            artworks={userArtworks}
            onUserUpdate={setCurrentUser}
            onNavigate={handleNavigation}
            onLogout={handleLogout}
          />
        );

      case 'identity': {
        // Use selectedArtworkId if set, otherwise latest
        const artworkForIdentity =
          userArtworks.find(a => a.id === selectedArtworkId) || latestArtwork;
        return (
          <IdentityPage
            artworks={userArtworks}
            artworkId={artworkForIdentity?.id}
            currentUser={currentUser}
            onNavigate={handleNavigation}
          />
        );
      }

      case 'identity-history':
        return (
          <IdentityHistoryPage
            artworks={userArtworks}
            currentUser={currentUser}
            onNavigate={handleNavigation}
          />
        );

      case 'identity-trait':
        return (
          <TraitDetailPage
            key={selectedArtworkId}
            traitKey={selectedArtworkId}
            artworks={userArtworks}
            currentUser={currentUser}
            onNavigate={handleNavigation}
          />
        );

      case 'chat':
        return (
          <ChatPage
            key={`${chatArtworkId || 'general'}:${chatInitialPrompt || ''}`}
            artworks={userArtworks}
            currentUser={currentUser}
            initialArtworkId={chatArtworkId}
            initialPrompt={chatInitialPrompt}
            onArtworkCreated={handleArtworkAddedInPlace}
            onNavigate={handleNavigation}
          />
        );

      case 'not-found':
        return (
          <section className="pg art-missing">
            <p className="pg-kicker">404 · Not found</p>
            <h1 className="pg-title">This page is not in OSCILL.</h1>
            <p className="pg-lead">The link may be out of date, or the page may have moved.</p>
            <Button arrow onClick={() => handleNavigation('dashboard')}>Return home</Button>
          </section>
        );

      default:
        return (
          <HomePage
            currentUser={currentUser}
            artworks={userArtworks}
            onNavigate={handleNavigation}
          />
        );
    }
  };

  if (import.meta.env.DEV && window.location.pathname === '/dev/loader') {
    return (
      <div className="os-splash os-splash--pure">
        <OscillLoader size="lg" label="Loading OSCILL" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="os-splash">
        <OscillLoader size="lg" label="Loading OSCILL" />
      </div>
    );
  }

  if (showResetPassword) return <ResetPasswordPage />;

  if (!isAuthenticated) {
    return <LandingPage onAuthSuccess={handleAuthSuccess} />;
  }

  if (onboarding) {
    return (
      <OnboardingFlow
        user={currentUser}
        artworks={userArtworks}
        onUserChange={(changes) => setCurrentUser(prev => ({ ...prev, ...changes }))}
        onArtworkCreated={handleArtworkAddedInPlace}
        onRefresh={handleArtworkAddedInPlace}
        onBack={handleOnboardingBack}
        onFinish={finishOnboarding}
        onLogout={handleLogout}
      />
    );
  }

  // Adding an artwork is a full-screen step flow with its own header.
  if (currentPage === 'add-artwork') {
    const leave = () => navigateTo(hasArtwork ? 'my-artwork' : 'dashboard');
    return (
      <AddArtworkFlow
        first={!hasArtwork}
        artworks={userArtworks}
        menuItems={[
          { id: 'leave', label: hasArtwork ? 'Artworks' : 'Home', onSelect: leave },
          { id: 'logout', label: 'Log out', onSelect: handleLogout },
        ]}
        onBackFromStart={leave}
        onCreated={handleArtworkAddedInPlace}
        onRefresh={handleArtworkAddedInPlace}
        onDone={handleArtworkFlowDone}
      />
    );
  }

  return (
    <div className="App">
      <Layout
        currentUser={currentUser}
        currentPage={currentPage}
        onNavigate={handleNavigation}
        onLogout={handleLogout}
        userArtwork={latestArtwork}
      >
        {renderPageContent()}
      </Layout>
    </div>
  );
};

export default App;

import { useEffect, useState } from 'react';
import AuthScreen from './public/AuthScreen.jsx';
import { About, BeginClosing, ForCreatives, Hero, HowItWorks, Mosaic } from './public/LandingSections.jsx';
import { Footer, PublicHeader } from './ui/index.js';

// Signed-out area: the landing page and the sign-up / sign-in screen. They
// share one URL; history state lets the browser Back button move between them.
const viewFromHistory = () => window.history.state?.publicView || 'landing';

const LandingPage = ({ onAuthSuccess }) => {
  const [view, setView] = useState(viewFromHistory);
  const [section, setSection] = useState(null); // landing section to scroll to

  useEffect(() => {
    const onPopState = () => { setView(viewFromHistory()); window.scrollTo(0, 0); };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (view !== 'landing' || !section) return undefined;
    // Deferred a tick so the mobile menu has released its scroll lock.
    const timer = setTimeout(() => {
      document.getElementById(section)?.scrollIntoView({ behavior: 'smooth' });
      setSection(null);
    });
    return () => clearTimeout(timer);
  }, [view, section]);

  const openAuth = (mode) => {
    const method = view === 'landing' ? 'pushState' : 'replaceState';
    const nextDepth = method === 'pushState'
      ? (window.history.state?.oscillDepth || 0) + 1
      : (window.history.state?.oscillDepth || 0);
    window.history[method]({ publicView: mode, oscillDepth: nextDepth }, '');
    setView(mode);
    window.scrollTo(0, 0);
  };

  const openLanding = (target = null) => {
    if (view !== 'landing') {
      window.history.replaceState({}, '');
      setView('landing');
      window.scrollTo(0, 0);
    }
    if (target) setSection(target);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const links = [
    { id: 'about', label: 'About', onSelect: () => openLanding('about') },
    { id: 'how-it-works', label: 'How It Works', onSelect: () => openLanding('how-it-works') },
    { id: 'for-creatives', label: 'For Creatives', onSelect: () => openLanding('for-creatives') },
  ];
  const begin = () => openAuth('signup');

  return (
    <div className="lp">
      <PublicHeader
        links={links}
        onSignIn={() => openAuth('login')}
        onBegin={begin}
        onHome={() => openLanding()}
        mobileText={view === 'landing' ? undefined : 'menu'}
        current={view === 'login' ? 'sign-in' : undefined}
      />

      {view === 'landing' ? (
        <>
          <main>
            <Hero onBegin={begin} />
            <About />
            <Mosaic />
            <HowItWorks />
            <ForCreatives />
            <BeginClosing onBegin={begin} onHow={() => openLanding('how-it-works')} />
          </main>
          <Footer
            wordmark
            links={[
              links[1],
              links[2],
              { ...links[0], label: 'About Oscill' },
              // No privacy policy page exists yet, so this is not a link.
              { id: 'privacy', label: 'Privacy Policy' },
            ]}
          />
        </>
      ) : (
        <AuthScreen mode={view} onModeChange={openAuth} onAuthSuccess={onAuthSuccess} />
      )}
    </div>
  );
};

export default LandingPage;

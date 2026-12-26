import { useEffect, useRef } from 'react';
import CollectionsSection from './profile/CollectionsSection.jsx';
import TimelinePage from './TimelinePage.jsx';
import ComparisonPage from './ComparisonPage.jsx';
import Reflections from './Reflections.jsx';

const ARCHIVES_NAV = [
  { id: 'archives', label: 'Collections' },
  { id: 'archives-timeline', label: 'Timeline' },
  { id: 'archives-compare', label: 'Compare' },
  { id: 'archives-reflections', label: 'Reflections' },
];

const ArchivesPage = ({
  section = 'archives',
  artworks = [],
  currentUser,
  initialArtworkId = null,
  onNavigate,
}) => {
  const activeId = section === 'archives-collections' ? 'archives' : section;
  const activeTabRef = useRef(null);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({
      behavior: 'auto',
      inline: 'nearest',
      block: 'nearest',
    });
  }, [activeId]);

  const renderSection = () => {
    switch (activeId) {
      case 'archives-timeline':
        return <TimelinePage artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
      case 'archives-compare':
        return <ComparisonPage artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
      case 'archives-reflections':
        return (
          <Reflections
            onNavigate={onNavigate}
            currentUser={currentUser}
            artworks={artworks}
            initialArtworkId={initialArtworkId}
          />
        );
      default:
        return <CollectionsSection artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
    }
  };

  return (
    <div className="pg arch">
      <nav className="arch-nav" aria-label="Archives navigation">
        <div className="prof-nav-group">
          <p className="pg-kicker">Your archive</p>
          <div className="prof-nav-list">
            {ARCHIVES_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`prof-nav-btn${activeId === item.id ? ' prof-nav-btn--active' : ''}`}
                aria-current={activeId === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span>{item.label}</span>
                <span className="prof-nav-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>
      </nav>

      <nav className="arch-mobile-nav" aria-label="Archives tabs">
        <p className="pg-kicker">Your archive</p>
        <div className="arch-tabs">
          {ARCHIVES_NAV.map((item) => {
            const active = activeId === item.id;
            return (
              <button
                key={item.id}
                ref={active ? activeTabRef : undefined}
                type="button"
                className={`arch-tab${active ? ' arch-tab--active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      <section className="arch-body">{renderSection()}</section>
    </div>
  );
};

export default ArchivesPage;

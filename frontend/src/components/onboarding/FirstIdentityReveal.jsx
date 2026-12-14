import { useEffect, useMemo, useState } from 'react';
import { identity as identityApi } from '../../api.js';
import { chipTraits, isIncluded } from '../../utils/archive.js';
import { AppHeader, ArtworkImage, Button, OscillLoader } from '../ui/index.js';

const typeOf = (t) => t.trait_type || t.type;

function pickEarlySignals(traits = []) {
  const seen = new Set();
  const unique = (list) => list.filter((t) => {
    const key = (t.label || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const chips = unique(chipTraits(traits).filter(isIncluded));
  if (chips.length > 0) return chips.slice(0, 3);

  const sliders = traits
    .filter((t) => typeOf(t) === 'slider' && t.is_confirmed !== false && parseFloat(t.value) > 0)
    .sort((a, b) => parseFloat(b.value) - parseFloat(a.value));
  return unique(sliders).slice(0, 3);
}

/**
 * First Identity Reveal — shown at the end of onboarding right after the
 * user's first artwork finishes processing. Matches desktop and mobile
 * OSCILL frames using existing GET /api/identity/template/:artworkId data.
 */
const FirstIdentityReveal = ({
  user,
  artworks = [],
  artworkId,
  fallbackArtwork = null,
  onRefresh,
  onFinish,
  onLogout,
}) => {
  const targetId = artworkId || fallbackArtwork?.id || artworks[0]?.id || null;
  const art = artworks.find((a) => a.id === targetId)
    || (fallbackArtwork?.id === targetId ? fallbackArtwork : null)
    || artworks[0]
    || fallbackArtwork
    || null;

  const [traits, setTraits] = useState([]);
  const [loadingSignals, setLoadingSignals] = useState(Boolean(art?.id));

  // If artworks have not hydrated yet (e.g. after a refresh), poll until the work arrives.
  useEffect(() => {
    if (art || !onRefresh) return undefined;
    onRefresh();
    const interval = setInterval(onRefresh, 4000);
    return () => clearInterval(interval);
  }, [art, onRefresh]);

  // Load observed/confirmed early signals from GET /api/identity/template/:artworkId.
  // Re-runs when background processing flips art.status from 'processing' to 'completed'.
  useEffect(() => {
    if (!art?.id) {
      setTraits([]);
      setLoadingSignals(false);
      return undefined;
    }
    if (art.status === 'processing') {
      setLoadingSignals(true);
      return undefined;
    }

    let cancelled = false;
    setLoadingSignals(true);

    const load = async () => {
      try {
        const res = await identityApi.getTemplate(art.id);
        if (cancelled) return;
        if (res?.traits?.length > 0) {
          setTraits(res.traits);
          setLoadingSignals(false);
          return;
        }
        const profile = await identityApi.getProfileData().catch(() => null);
        if (cancelled) return;
        const match = profile?.identities?.find((i) => i.artwork_id === art.id);
        setTraits(match?.traits || []);
      } catch {
        if (!cancelled) setTraits([]);
      } finally {
        if (!cancelled) setLoadingSignals(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [art?.id, art?.status]);

  const signals = useMemo(() => pickEarlySignals(traits), [traits]);
  const isProcessing = art?.status === 'processing';
  const metaLine = [art?.title || 'Untitled', art?.artist].filter(Boolean).join(' · ');

  const navItems = [
    { id: 'dashboard', label: 'Home', active: false },
    { id: 'my-artwork', label: 'Artwork', active: false },
    { id: 'identity', label: 'Identity', active: true },
    { id: 'chat', label: 'Chat', active: false },
  ];

  return (
    <div className="reveal">
      <AppHeader
        user={user}
        navItems={navItems}
        accountItems={[]}
        accountActive={false}
        sectionName="Identity"
        onNavigate={(pageId) => onFinish(pageId)}
        onHome={() => onFinish('dashboard')}
        onAdd={() => onFinish('add-artwork')}
        onLogout={onLogout}
      />

      <main className="reveal-main">
        <section className="reveal-art-col" aria-label="First artwork">
          <div className="reveal-art-stage">
            {art
              ? <ArtworkImage artwork={art} eager />
              : <span className="os-card-placeholder">Artwork 01</span>}
          </div>

          <div className="reveal-art-caption">
            <span className="reveal-art-meta">{metaLine}</span>
            <span className="reveal-art-index">Artwork 01</span>
          </div>

          <div className="reveal-origin">
            <p className="reveal-kicker">From one artwork</p>
            <p className="reveal-origin-text">
              These first signals come from this artwork and the feedback you gave OSCILL.
            </p>
          </div>
        </section>

        <section className="reveal-body-col">
          <header className="reveal-head">
            <p className="reveal-kicker">Early signals · 01</p>
            <h1 className="reveal-title">Your identity is beginning to take shape.</h1>
            <p className="reveal-lead">
              Identity takes time. As you add more artwork, these signals may strengthen, change, or disappear.
            </p>
          </header>

          <div className="reveal-panel">
            {signals.length > 0 ? (
              <ul className="reveal-signals">
                {signals.map((trait) => {
                  const reason = typeof trait.reason === 'string' ? trait.reason.trim() : '';
                  return (
                    <li key={trait.id || trait.label} className="reveal-signal">
                      <span className="reveal-signal-kicker">Early signal</span>
                      <div className="reveal-signal-card">
                        <span className="reveal-signal-dot" aria-hidden="true">•</span>
                        <h2 className="reveal-signal-name">{trait.label}</h2>
                      </div>
                      {reason && <p className="reveal-signal-reason">{reason}</p>}
                    </li>
                  );
                })}
              </ul>
            ) : loadingSignals || isProcessing ? (
              <div className="reveal-status" role="status" aria-live="polite">
                <OscillLoader size="sm" label={null} />
                <p>OSCILL is reading the first signals from this artwork…</p>
              </div>
            ) : (
              <div className="reveal-status">
                <p>Early signals will appear on your Identity page once OSCILL completes its reading of this artwork.</p>
              </div>
            )}
          </div>

          <div className="reveal-foot">
            <p className="reveal-next-note">
              The next artwork may reinforce, complicate, or challenge what OSCILL currently notices.
            </p>
            <div className="reveal-actions">
              <Button className="reveal-cta reveal-cta--add" arrow onClick={() => onFinish('add-artwork')}>
                Add another artwork
              </Button>
              <Button variant="outline" className="reveal-cta reveal-cta--explore" arrow onClick={() => onFinish('identity')}>
                Explore my identity
              </Button>
              <Button variant="text" className="reveal-cta reveal-cta--home" onClick={() => onFinish('dashboard')}>
                Continue to home
              </Button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

export default FirstIdentityReveal;

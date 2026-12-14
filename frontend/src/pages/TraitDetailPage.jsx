import { useEffect, useState } from 'react';
import { identity as identityApi } from '../api.js';
import TraitFeedbackPanel from '../components/identity/TraitFeedbackPanel.jsx';
import { ArtworkImage, Button, OscillLoader } from '../components/ui/index.js';
import { formatDate } from '../utils/dateUtils.js';

const MATURITY_STEPS = ['Early', 'Emerging', 'Strengthening', 'Persistent', 'Fading'];

const TraitDetailPage = ({ traitKey, artworks = [], currentUser, onNavigate }) => {
  const [trait, setTrait] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const tz = currentUser?.timezone || 'UTC';
  const lang = currentUser?.language || 'en';
  const date = (val) => formatDate(val, tz, lang);

  const loadDetail = async (key = traitKey) => {
    if (!key) {
      setLoading(false);
      setError('No trait specified.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await identityApi.getTraitDetail(key);
      setTrait(res?.trait || null);
    } catch (err) {
      setTrait(null);
      setError(err.message || 'Could not find this trait in your archive.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail(traitKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traitKey]);

  if (loading) {
    return (
      <div className="id-page">
        <section className="pg id-section">
          <p className="pg-kicker">Trait detail</p>
          <div className="os-page-loader">
            <OscillLoader size="md" label="Reading trait history" />
            <p className="id-quiet">Reading trait history…</p>
          </div>
        </section>
      </div>
    );
  }

  if (!trait) {
    return (
      <div className="id-page">
        <section className="pg id-empty">
          <p className="pg-kicker">Trait detail</p>
          <h1>This trait is not in your current archive.</h1>
          <p className="id-quiet">{error || 'It may have been renamed, cleared, or not yet extracted.'}</p>
          <div className="id-head-actions">
            <Button arrow onClick={() => onNavigate('identity')}>Return to Identity</Button>
          </div>
        </section>
      </div>
    );
  }

  const artworksById = Object.fromEntries(artworks.map((a) => [a.id, a]));
  const latestOcc = trait.occurrences?.[0] || null;
  const feedbackTarget = trait.latest_trait_id
    ? {
      id: trait.latest_trait_id,
      label: trait.label,
      slug: trait.slug,
      state: trait.state,
      reason: trait.reason,
      is_confirmed: trait.is_confirmed,
      feedback_status: trait.feedback_status,
    }
    : null;

  const handleFeedbackUpdated = (res) => {
    if (res?.trait_detail) {
      setTrait(res.trait_detail);
    } else if (res?.what_changed?.trait_slug) {
      loadDetail(res.what_changed.trait_slug);
    } else {
      loadDetail(trait.slug);
    }
  };

  return (
    <div className="id-page td-page">
      {/* ── Section 1: Editorial Trait Header ───────────────────── */}
      <section className="pg id-head-section">
        <button
          type="button"
          className="idh-back"
          onClick={() => onNavigate('identity')}
        >
          ← Back to Identity overview
        </button>

        <div className="id-head td-head">
          <div className="id-head-copy">
            <p className="pg-kicker">Trait detail · {trait.state}</p>
            <h1>{trait.label}</h1>
            <p className="id-lead">{trait.state_caption}</p>
            {trait.reason && (
              <blockquote className="td-reason-quote">“{trait.reason}”</blockquote>
            )}
            <div className="id-head-actions">
              <Button
                variant="outline"
                arrow
                onClick={() =>
                  onNavigate(
                    'chat',
                    null,
                    `Tell me more about why "${trait.label}" keeps showing up across my archive.`,
                  )
                }
              >
                Discuss this trait
              </Button>
              <Button variant="text" onClick={() => onNavigate('identity-history')}>
                View Identity History →
              </Button>
            </div>
          </div>

          <aside className="id-stats" aria-label="Trait summary">
            <div className="id-stat">
              <span className="id-stat-val">
                {trait.count} / {trait.total_works}
              </span>
              <span className="id-stat-sub">
                {trait.count === 1 ? 'Confirmed work' : 'Confirmed works'}
              </span>
            </div>
            {trait.first_seen && (
              <div className="id-stat td-stat-gap">
                <span className="id-stat-sub">First noticed · {date(trait.first_seen)}</span>
                {trait.last_seen && trait.last_seen !== trait.first_seen && (
                  <span className="id-stat-sub">Latest · {date(trait.last_seen)}</span>
                )}
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* ── Section 2: Maturity State Machine & Transitions ─────── */}
      <section className="id-pyramid-wrap">
        <div className="pg id-section">
          <p className="pg-kicker">Trait maturity state</p>
          <ol className="td-states" aria-label="Trait maturity stages">
            {MATURITY_STEPS.map((step) => {
              const isCurrent = trait.state === step;
              const visited = (trait.transitions || []).some((tr) => tr.state === step);
              return (
                <li
                  key={step}
                  className={`td-state${isCurrent ? ' td-state--current' : ''}${visited && !isCurrent ? ' td-state--visited' : ''}`}
                >
                  <span className="td-state-dot" aria-hidden="true" />
                  <span className="td-state-name">{step}</span>
                </li>
              );
            })}
          </ol>

          {trait.transitions?.length > 0 && (
            <div className="td-transitions">
              <p className="pg-kicker">State transitions</p>
              <ol className="td-trans-list">
                {trait.transitions.map((tr, i) => (
                  <li key={`${tr.state}-${i}`} className="td-trans-row">
                    <span className="td-trans-badge">{tr.state}</span>
                    <div className="td-trans-copy">
                      <p className="td-trans-meta">
                        {tr.artwork_title ? tr.artwork_title : 'Archive reading'}
                        {tr.date ? ` · ${date(tr.date)}` : ''}
                      </p>
                      {tr.reason && <p className="td-trans-reason">{tr.reason}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </section>

      {/* ── Section 3: Interactive Feedback ("What Changed") ────── */}
      {feedbackTarget && (
        <section className="pg id-section td-feedback-section">
          <p className="pg-kicker">Your response</p>
          <h2 className="td-section-title">Does “{trait.label}” feel true to your archive?</h2>
          <p className="id-quiet">
            Confirm, step back, or add your own wording — OSCILL will show you exactly what changed.
          </p>
          <div className="td-fb-wrap">
            <TraitFeedbackPanel
              trait={feedbackTarget}
              onUpdated={handleFeedbackUpdated}
              onContinueIdentity={() => onNavigate('identity')}
            />
          </div>
        </section>
      )}

      {/* ── Section 4: Contributing Artworks & Per-Work Captions ── */}
      {trait.occurrences?.length > 0 && (
        <section className="pg id-section id-works">
          <div className="id-works-head">
            <div>
              <p className="pg-kicker">Sources across your archive</p>
              <h2>Where OSCILL noticed “{trait.label}”.</h2>
            </div>
            {latestOcc?.artwork_id && (
              <Button variant="text" onClick={() => onNavigate('artwork', latestOcc.artwork_id)}>
                Latest artwork →
              </Button>
            )}
          </div>

          <ul className="id-works-grid">
            {trait.occurrences.map((occ) => {
              const artObj = (occ.artwork_id && artworksById[occ.artwork_id]) || {
                id: occ.artwork_id,
                title: occ.artwork_title,
                image_url: occ.image_url,
                artwork_type: occ.artwork_type,
              };
              return (
                <li key={occ.trait_id || `${occ.template_id}-${occ.artwork_id}`} className="id-work-card">
                  {occ.artwork_id && (
                    <button
                      type="button"
                      className="id-work-img"
                      onClick={() => onNavigate('artwork', occ.artwork_id)}
                      aria-label={`Open ${occ.artwork_title || 'artwork'}`}
                    >
                      <ArtworkImage artwork={artObj} />
                    </button>
                  )}
                  <div className="id-work-body">
                    <p className="pg-kicker">
                      {occ.is_confirmed ? (occ.feedback_status === 'resonated' ? 'Confirmed' : occ.feedback_status === 'refined' ? 'Refined' : 'Observed') : 'Not included'}
                      {occ.date ? ` · ${date(occ.date)}` : ''}
                    </p>
                    <h3>{occ.artwork_title || 'Untitled'}</h3>
                    {occ.reason && <p className="td-occ-reason">{occ.reason}</p>}
                    {occ.feedback_note && (
                      <p className="td-occ-note">Your note: “{occ.feedback_note}”</p>
                    )}
                    {occ.artwork_id && (
                      <Button variant="text" onClick={() => onNavigate('artwork', occ.artwork_id)}>
                        Open artwork →
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ── Section 5: Related Traits ───────────────────────────── */}
      {trait.related_traits?.length > 0 && (
        <section className="pg id-section td-related">
          <p className="pg-kicker">Often appears alongside</p>
          <h2 className="td-section-title">Related threads in your archive.</h2>
          <ul className="id-tag-list td-related-list">
            {trait.related_traits.map((rel) => (
              <li key={rel.slug}>
                <button
                  type="button"
                  className="td-related-btn"
                  onClick={() => onNavigate('identity-trait', rel.slug)}
                >
                  <span>{rel.label}</span>
                  <span className="id-tag-count">{rel.state}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default TraitDetailPage;

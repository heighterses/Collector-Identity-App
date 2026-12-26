import { useState, useEffect } from 'react';
import { reflection } from '../api.js';
import { Button, TextareaField } from '../components/ui/index.js';
import { formatDate } from '../utils/dateUtils.js';
import { normaliseImageUrl } from '../utils/imageUrl.js';
import { paragraphs } from '../utils/archive.js';
import { computeReflectionMetrics } from '../utils/reflectionMetrics.js';

const Reflections = ({ onNavigate, currentUser, artworks = [], initialArtworkId = null }) => {
  const [reflections, setReflections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [userInput, setUserInput] = useState('');
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiAction, setAiAction] = useState('');
  const [error, setError] = useState('');

  const artworkIdsKey = artworks.map((a) => a.id).join(',');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reflection.getAll()
      .then((res) => {
        if (cancelled) return;
        const valid = (res?.reflections || []).filter(Boolean);
        setReflections(valid);
        if (valid.length > 0) {
          const target = initialArtworkId ? valid.find((r) => r.artwork_id === initialArtworkId) : null;
          setSelectedId(target ? target.id : valid[0].id);
        }
      })
      .catch(() => { if (!cancelled) setError('Could not load reflections.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [artworkIdsKey, initialArtworkId]);

  const handleRefine = async (e) => {
    e.preventDefault();
    if (!userInput.trim() || !selectedId || loadingAI) return;
    setLoadingAI(true);
    setAiAction('refine');
    setError('');
    try {
      const res = await reflection.refine(selectedId, userInput.trim());
      if (res?.reflection) {
        setReflections((prev) => prev.map((r) => (r.id === selectedId ? res.reflection : r)));
        setUserInput('');
      }
    } catch (err) {
      setError(err.message || 'Could not refine reflection.');
    } finally {
      setLoadingAI(false);
      setAiAction('');
    }
  };

  const handleRegenerate = async (artworkId) => {
    if (!artworkId || loadingAI) return;
    setLoadingAI(true);
    setAiAction('regenerate');
    setError('');
    try {
      const res = await reflection.generateForArtwork(artworkId);
      if (res?.reflection) {
        setReflections((prev) => {
          const exists = prev.find((r) => r.artwork_id === artworkId);
          if (exists) return prev.map((r) => (r.artwork_id === artworkId ? res.reflection : r));
          return [res.reflection, ...prev];
        });
        setSelectedId(res.reflection.id);
      }
    } catch (err) {
      setError(err.message || 'Could not regenerate reflection.');
    } finally {
      setLoadingAI(false);
      setAiAction('');
    }
  };

  const selected = reflections.find((r) => r.id === selectedId) || null;
  const { totalReflections, worksCount } = computeReflectionMetrics(reflections, artworks);
  const imgSrc = normaliseImageUrl(selected?.artwork?.image_url);

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Your archive · Reflections</p>
        <h1 className="pg-title">Reflections</h1>
        <p className="pg-lead">
          {loading
            ? 'Reading your saved reflections…'
            : `${totalReflections} reflection${totalReflections === 1 ? '' : 's'} across ${worksCount} artwork${worksCount === 1 ? '' : 's'}.`}
        </p>
      </header>

      {error && <p className="pg-error" role="alert">{error}</p>}

      {loading ? (
        <p className="art-quiet" style={{ marginTop: 'var(--sp-6)' }}>Loading reflections…</p>
      ) : !artworks.length ? (
        <div className="prof-empty">
          <h2>No reflections yet</h2>
          <p>Add an artwork to your archive and a personal reflection will be generated for you.</p>
          <Button onClick={() => onNavigate('add-artwork')}>Add artwork</Button>
        </div>
      ) : !reflections.length ? (
        <div className="prof-empty">
          <h2>No reflections generated yet</h2>
          <p>Open any work in your archive to generate a reflection.</p>
          <Button onClick={() => onNavigate('my-artwork')}>Open archive</Button>
        </div>
      ) : (
        <div className="prof-rf-layout">
          <nav className="prof-rf-list" aria-label="Reflections list">
            {reflections.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`prof-rf-item${selectedId === r.id ? ' prof-rf-item--active' : ''}`}
                onClick={() => { setSelectedId(r.id); setUserInput(''); }}
              >
                <span className="prof-rf-item-title">{r.artwork?.title || 'Untitled'}</span>
                {r.created_at && (
                  <span className="prof-rf-item-date">
                    {formatDate(r.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}
                  </span>
                )}
              </button>
            ))}
          </nav>

          {selected && (
            <article className="prof-panel" style={{ marginTop: 0 }}>
              <div className="prof-event-head">
                <div>
                  <p className="pg-kicker">OSCILL reflection</p>
                  <h2 className="prof-section-title">{selected.artwork?.title || 'Untitled'}</h2>
                </div>
                <Button variant="text" onClick={() => onNavigate('artwork', selected.artwork_id)}>
                  Open artwork →
                </Button>
              </div>

              {imgSrc && (
                <img
                  src={imgSrc}
                  alt={selected.artwork?.title || 'Artwork'}
                  className="prof-rf-img"
                />
              )}

              <div className="art-text">
                {paragraphs(selected.content).map((p, i) => <p key={i}>{p}</p>)}
              </div>

              <form className="art-refine" onSubmit={handleRefine}>
                <TextareaField
                  title="Refine this reflection"
                  rows={3}
                  placeholder="Share a thought, feeling, or direction to refine this reflection…"
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  disabled={loadingAI}
                />
                <div className="art-refine-actions">
                  <Button type="submit" size="sm" disabled={loadingAI || !userInput.trim()}>
                    {loadingAI && aiAction === 'refine' ? 'Refining…' : 'Refine'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={loadingAI}
                    onClick={() => handleRegenerate(selected.artwork_id)}
                  >
                    {loadingAI && aiAction === 'regenerate' ? 'Regenerating…' : 'Regenerate'}
                  </Button>
                </div>
              </form>
            </article>
          )}
        </div>
      )}
    </div>
  );
};

export default Reflections;

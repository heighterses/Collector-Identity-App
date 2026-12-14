import { useState } from 'react';
import { artwork as artworkApi } from '../api.js';
import ConfirmModal from '../components/ConfirmModal.jsx';
import TraitFeedbackPanel from '../components/identity/TraitFeedbackPanel.jsx';
import ReflectionHeadline from '../components/ReflectionHeadline.jsx';
import ArtworkMissing from './ArtworkMissing.jsx';
import useArtworkReading from './useArtworkReading.js';
import { ArtworkImage, Button, TextareaField } from '../components/ui/index.js';
import { chipTraits, isIncluded, paragraphs, slugifyTrait } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

const two = (n) => String(n).padStart(2, '0');
const RELATIONSHIP_LABELS = {
  created: 'Created',
  collected: 'Collected',
  discovered: 'Discovered',
};

const ArtworkDetailPage = ({ artworks, artworkId, currentUser, onNavigate, onDeleted }) => {
  const index = artworks.findIndex((a) => a.id === artworkId);
  const art = artworks[index] || null;
  const reading = useArtworkReading(art);
  const [words, setWords] = useState('');
  const [selectedTraitId, setSelectedTraitId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  if (!art) return <ArtworkMissing onBack={() => onNavigate('my-artwork')} />;

  const processing = art.status === 'processing';
  const traits = chipTraits(reading.traits);
  const added = formatDate(art.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en');
  const isText = art.artwork_type === 'text';
  const relationshipLabel = art.relationship
    ? (RELATIONSHIP_LABELS[art.relationship.toLowerCase()] || art.relationship)
    : '';
  const creatorYear = [art.artist, art.year].filter(Boolean).join(' · ');
  const discuss = () => onNavigate('chat', art.id);

  const remove = async () => {
    setDeleting(true);
    try {
      await artworkApi.deleteMine(art.id);
      setConfirming(false);
      await onDeleted();
    } catch (err) {
      setConfirming(false);
      setDeleteError(err.message || 'Delete failed');
      setDeleting(false);
    }
  };

  const refine = async (e) => {
    e.preventDefault();
    if (words.trim() && await reading.refine(words.trim())) setWords('');
  };

  // The main action sits beside the title so it is on the first screen.
  const mainAction = !reading.loading && !reading.reflection && !processing
    ? (
      <Button onClick={reading.generate} disabled={reading.action !== ''}>
        {reading.action === 'generate' ? 'Reflecting…' : 'Generate reflection'}
      </Button>
    )
    : <Button onClick={discuss}>Discuss this artwork</Button>;

  return (
    <article className="art">
      <section className="pg art-top">
        <figure className="art-figure">
          <div className="art-picture"><ArtworkImage artwork={art} eager /></div>
          <figcaption>
            <span>Private archive</span>
            <span>{two(index + 1)} / {two(artworks.length)}</span>
          </figcaption>
        </figure>

        <div className="art-info">
          <Button variant="text" className="art-back" onClick={() => onNavigate('my-artwork')}>
            <span aria-hidden="true">← </span>Your archive
          </Button>
          <p className="pg-kicker">{relationshipLabel || (isText ? 'Written work' : 'Artwork')}</p>
          <h1 className="art-title">{art.title || 'Untitled'}</h1>
          <p className="art-sub">{creatorYear || `Added ${added}`}</p>
          {(art.where_encountered || creatorYear) && (
            <dl className="art-meta">
              {art.where_encountered && (
                <div className="art-meta-item">
                  <dt>Where encountered</dt>
                  <dd>{art.where_encountered}</dd>
                </div>
              )}
              {creatorYear && (
                <div className="art-meta-item">
                  <dt>Added</dt>
                  <dd>{added}</dd>
                </div>
              )}
            </dl>
          )}
          <div className="art-main-action">{mainAction}</div>
          {art.description && (
            <div className="art-why">
              <p className="art-why-title">{isText ? 'The work, in your words' : 'Why you added it'}</p>
              <blockquote>“{art.description}”</blockquote>
            </div>
          )}
          <Button variant="text" className="art-delete" onClick={() => setConfirming(true)}>Delete artwork</Button>
          {deleteError && <p className="pg-error" role="alert">{deleteError}</p>}
        </div>
      </section>

      <div className="art-lower">
        <section className="pg art-body">
          <div className="art-reading">
            <p className="pg-kicker">OSCILL reflection</p>
            {reading.loading && <p className="art-quiet">Loading the reflection…</p>}
            {!reading.loading && !reading.reflection && (
              <>
                <h2>{processing ? 'OSCILL is still looking.' : 'No reflection yet.'}</h2>
                <p className="art-quiet">
                  {processing
                    ? 'The reflection appears here as soon as it is ready.'
                    : 'Ask for one whenever you are ready.'}
                </p>
              </>
            )}
            {reading.reflection && (
              <>
                <ReflectionHeadline
                  variant="detail"
                  reflection={reading.reflection}
                  artworkTitle={art.title}
                  onSave={reading.updateHeadline}
                  disabled={reading.action !== ''}
                />
                <div className="art-text">
                  {paragraphs(reading.reflection.content).map((p, i) => <p key={i}>{p}</p>)}
                </div>
                <p className="art-note">This is a proposal, not a definition. Your responses continue to shape the reading.</p>
                <Button variant="text" onClick={() => onNavigate('artwork-reflection', art.id)}>View the short reading →</Button>

                <form className="art-refine" onSubmit={refine}>
                  <TextareaField
                    title="Refine this reflection"
                    rows={3}
                    placeholder="Share a thought, feeling, or direction to refine this reflection…"
                    value={words}
                    onChange={(e) => setWords(e.target.value)}
                    disabled={reading.action !== ''}
                  />
                  <div className="art-refine-actions">
                    <Button type="submit" disabled={reading.action !== '' || !words.trim()}>
                      {reading.action === 'refine' ? 'Refining…' : 'Refine'}
                    </Button>
                    <Button variant="outline" onClick={reading.generate} disabled={reading.action !== ''}>
                      {reading.action === 'generate' ? 'Regenerating…' : 'Regenerate'}
                    </Button>
                  </div>
                </form>
              </>
            )}
            {reading.error && <p className="pg-error" role="alert">{reading.error}</p>}
          </div>

          <aside className="art-side">
            <p className="art-side-title">Traits / themes</p>
            {traits.length > 0 ? (
              <>
                <ul className="trait-list">
                  {traits.map((t) => {
                    const included = isIncluded(t);
                    const isSelected = selectedTraitId === t.id;
                    return (
                      <li key={t.id} className={included ? 'trait-row trait-row--stack' : 'trait-row trait-row--stack trait-row--off'}>
                        <button
                          type="button"
                          className={`trait-row-btn${isSelected ? ' trait-row-btn--active' : ''}`}
                          onClick={() => setSelectedTraitId((prev) => (prev === t.id ? null : t.id))}
                          aria-expanded={isSelected}
                        >
                          <span className="trait-name">
                            <span className="trait-dot" aria-hidden="true">•</span>
                            {t.label}
                          </span>
                          <span className="trait-state">
                            {!included
                              ? 'Not included'
                              : t.feedback_status === 'resonated'
                                ? `${t.state || 'Early'} · Resonates`
                                : t.feedback_status === 'refined'
                                  ? `${t.state || 'Early'} · Refined`
                                  : (t.state || 'Observed')}
                          </span>
                        </button>
                        {t.reason && <p className="trait-reason">{t.reason}</p>}
                        {isSelected && (
                          <div className="trait-fb-inline">
                            <TraitFeedbackPanel
                              trait={t}
                              compact
                              onUpdated={() => reading.refreshTraits().catch(() => {})}
                              onOpenTraitDetail={(slug) => onNavigate('identity-trait', slug || slugifyTrait(t.label))}
                              onContinueIdentity={() => onNavigate('identity', art.id)}
                              onClose={() => setSelectedTraitId(null)}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <Button variant="text" onClick={() => onNavigate('identity', art.id)}>Adjust traits on Identity →</Button>
                <p className="art-small">
                  These may strengthen, change, or fade as more artwork and feedback are added. No
                  single work defines your Identity.
                </p>
              </>
            ) : (
              <p className="art-small">{reading.loading ? 'Loading…' : 'No traits have been noticed for this work yet.'}</p>
            )}
            <Button block arrow className="art-discuss" onClick={discuss}>Discuss this artwork</Button>
          </aside>
        </section>
      </div>

      <ConfirmModal
        isOpen={confirming}
        title="Delete artwork?"
        message="This action cannot be undone."
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        cancelLabel="Cancel"
        onConfirm={remove}
        onCancel={() => { if (!deleting) setConfirming(false); }}
        danger
      />
    </article>
  );
};

export default ArtworkDetailPage;

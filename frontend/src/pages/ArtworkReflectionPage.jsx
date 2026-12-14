import { useState } from 'react';
import ArtworkMissing from './ArtworkMissing.jsx';
import useArtworkReading from './useArtworkReading.js';
import TraitFeedbackPanel from '../components/identity/TraitFeedbackPanel.jsx';
import ReflectionHeadline from '../components/ReflectionHeadline.jsx';
import { ArtworkImage, Button } from '../components/ui/index.js';
import { chipTraits, isIncluded, paragraphs, slugifyTrait } from '../utils/archive.js';

/**
 * "Artwork Reflection" frame with inline observation interaction:
 * clicking an observation opens "Yes, this resonates" / "Not quite" /
 * "Tell OSCILL more" and confirms what changed in your Identity.
 */
const ArtworkReflectionPage = ({ artworks, artworkId, onNavigate }) => {
  const art = artworks.find((a) => a.id === artworkId) || null;
  const reading = useArtworkReading(art);
  const [selectedTraitId, setSelectedTraitId] = useState(null);

  if (!art) return <ArtworkMissing onBack={() => onNavigate('my-artwork')} />;

  const text = paragraphs(reading.reflection?.content);
  const traits = chipTraits(reading.traits).slice(0, 8);
  const activeTrait = traits.find((t) => t.id === selectedTraitId) || null;

  const badgeFor = (t) => {
    if (!isIncluded(t) || t.feedback_status === 'rejected') return 'Set aside';
    if (t.feedback_status === 'resonated') return 'Resonates';
    if (t.feedback_status === 'refined') return 'Refined';
    return t.state || 'Respond →';
  };

  return (
    <article className="pg seen">
      <div className="seen-picture"><ArtworkImage artwork={art} eager /></div>
      <div className="seen-words">
        <p className="pg-kicker">What OSCILL noticed</p>
        <h1 className="art-title">{art.title || 'Untitled'}</h1>
        <div className="seen-actions">
          <Button onClick={() => onNavigate('identity', art.id)}>Continue to identity</Button>
          <Button variant="text" onClick={() => onNavigate('artwork', art.id)}>Open artwork →</Button>
        </div>

        {reading.loading && <p className="art-quiet">Loading the reflection…</p>}
        {!reading.loading && !reading.reflection && (
          <p className="art-quiet">
            {art.status === 'processing' ? 'OSCILL is still looking.' : 'There is no reflection for this work yet.'}
          </p>
        )}
        {reading.reflection && (
          <ReflectionHeadline
            variant="seen"
            reflection={reading.reflection}
            artworkTitle={art.title}
            onSave={reading.updateHeadline}
            disabled={reading.action !== ''}
          />
        )}
        {text.length > 0 && (
          <>
            <p className="seen-lead">{text[0]}</p>
            {text.length > 1 && (
              <Button variant="text" onClick={() => onNavigate('artwork', art.id)}>Read the full reflection →</Button>
            )}
          </>
        )}
        {reading.error && <p className="pg-error" role="alert">{reading.error}</p>}

        {traits.length > 0 && (
          <>
            <h2>Does this feel like you?</h2>
            <p className="art-small">
              Feedback is optional and exploratory. Select any observation to confirm, step back, or tell OSCILL more.
            </p>
            <ul className="seen-traits">
              {traits.map((t) => {
                const isSelected = selectedTraitId === t.id;
                const excluded = !isIncluded(t);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      className={`${isSelected ? 'seen-trait--active' : ''}${excluded ? ' seen-trait--off' : ''}`.trim()}
                      aria-expanded={isSelected}
                      onClick={() => setSelectedTraitId((prev) => (prev === t.id ? null : t.id))}
                    >
                      <span className="seen-trait-label">
                        <span className="seen-trait-dash" aria-hidden="true">—</span>
                        <span>{t.label}</span>
                      </span>
                      <span className="trait-state">{badgeFor(t)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {activeTrait && (
              <div className="seen-fb-wrap">
                <TraitFeedbackPanel
                  trait={activeTrait}
                  onUpdated={() => reading.refreshTraits().catch(() => {})}
                  onOpenTraitDetail={(slug) => onNavigate('identity-trait', slug || slugifyTrait(activeTrait.label))}
                  onContinueIdentity={() => onNavigate('identity', art.id)}
                  onClose={() => setSelectedTraitId(null)}
                />
              </div>
            )}
          </>
        )}
        <p className="art-small seen-foot">This reading is only a starting point, not a definition of you.</p>
      </div>
    </article>
  );
};

export default ArtworkReflectionPage;

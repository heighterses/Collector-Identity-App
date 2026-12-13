import ArtworkMissing from './ArtworkMissing.jsx';
import useArtworkReading from './useArtworkReading.js';
import ReflectionHeadline from '../components/ReflectionHeadline.jsx';
import { ArtworkImage, Button } from '../components/ui/index.js';
import { chipTraits, isIncluded, paragraphs } from '../utils/archive.js';

/**
 * "Artwork Reflection" frame. Answering each observation needs backend work
 * that does not exist yet, so traits link to the Identity page, where they can
 * already be included or excluded.
 */
const ArtworkReflectionPage = ({ artworks, artworkId, onNavigate }) => {
  const art = artworks.find((a) => a.id === artworkId) || null;
  const reading = useArtworkReading(art);

  if (!art) return <ArtworkMissing onBack={() => onNavigate('my-artwork')} />;

  const text = paragraphs(reading.reflection?.content);
  const traits = chipTraits(reading.traits).filter(isIncluded).slice(0, 8);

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
            <p className="art-small">Feedback is optional and exploratory. Adjust only the observations that interest you.</p>
            <ul className="seen-traits">
              {traits.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onNavigate('identity', art.id)}>
                    <span className="seen-trait-label">
                      <span className="seen-trait-dash" aria-hidden="true">—</span>
                      <span>{t.label}</span>
                    </span>
                    <span className="trait-state">Adjust →</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="art-small seen-foot">This reading is only a starting point, not a definition of you.</p>
      </div>
    </article>
  );
};

export default ArtworkReflectionPage;

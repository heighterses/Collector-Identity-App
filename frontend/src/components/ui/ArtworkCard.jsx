import ArtworkImage from './ArtworkImage.jsx';

/**
 * Library card. `artist`, `year` and `relationship` are optional until the
 * backend provides them; `byline` replaces artist and year. `actions` renders
 * extra controls under the card, `overlay` on top of the picture.
 */
const ArtworkCard = ({
  artwork, byline, artist, year, relationship, status, onOpen, openLabel, pressed, actions, overlay,
}) => {
  const line = byline || [artist, year].filter(Boolean).join(' · ');
  return (
    <article className={`os-card${pressed ? ' os-card--selected' : ''}`}>
      <div className="os-card-frame">
        <button type="button" className="os-card-media" onClick={onOpen} aria-label={openLabel} aria-pressed={pressed}>
          <ArtworkImage artwork={artwork} />
        </button>
        {overlay}
      </div>
      <div className="os-card-body">
        <div>
          <h3 className="os-card-title">{artwork.title || 'Untitled'}</h3>
          {line && <p className="os-card-byline">{line}</p>}
        </div>
        {(relationship || status) && (
          <p className="os-card-meta">
            {relationship && <span>{relationship}</span>}
            {status && <span className="os-card-status">{status}</span>}
          </p>
        )}
      </div>
      {actions && <div className="os-card-actions">{actions}</div>}
    </article>
  );
};

export default ArtworkCard;

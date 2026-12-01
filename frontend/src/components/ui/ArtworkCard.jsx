import { useEffect, useState } from 'react';
import { normaliseImageUrl } from '../../utils/imageUrl.js';

const CardMedia = ({ src, alt, artworkType }) => {
  const url = artworkType === 'text' ? null : normaliseImageUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);

  if (!url || failed) {
    const reason = artworkType === 'text' ? 'Text artwork' : failed ? 'Image unavailable' : 'No image';
    return <span className="os-card-placeholder">{reason}</span>;
  }
  return <img className="os-card-img" src={url} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
};

/**
 * Library card. `relationship` and `status` are optional until the backend
 * provides them. `actions` renders extra controls (e.g. delete).
 */
const ArtworkCard = ({
  title, imageSrc, artworkType = 'image', artist, year, relationship, status, onOpen, actions,
}) => {
  const byline = [artist, year].filter(Boolean).join(' · ');
  const media = <CardMedia src={imageSrc} alt={title || 'Artwork'} artworkType={artworkType} />;
  return (
    <article className="os-card">
      {onOpen ? (
        <button type="button" className="os-card-media" onClick={onOpen}>{media}</button>
      ) : (
        <div className="os-card-media">{media}</div>
      )}
      <div className="os-card-body">
        <div>
          <h3 className="os-card-title">{title || 'Untitled'}</h3>
          {byline && <p className="os-card-byline">{byline}</p>}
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

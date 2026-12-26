import { useEffect, useState } from 'react';
import { normaliseImageUrl } from '../../utils/imageUrl.js';

/** An artwork's picture, or a labelled placeholder for text and missing images. */
const ArtworkImage = ({ artwork, className = '', eager = false, onLoad, imgRef, draggable }) => {
  const url = artwork.artwork_type === 'text' ? null : normaliseImageUrl(artwork.image_url);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);

  if (!url || failed) {
    const reason = artwork.artwork_type === 'text' ? 'Text artwork' : failed ? 'Image unavailable' : 'No image';
    return <span className={`os-card-placeholder ${className}`}>{reason}</span>;
  }
  return (
    <img
      ref={imgRef}
      className={`os-card-img ${className}`}
      src={url}
      alt={artwork.title || 'Artwork'}
      loading={eager ? undefined : 'lazy'}
      draggable={draggable}
      onLoad={onLoad}
      onError={() => setFailed(true)}
    />
  );
};

export default ArtworkImage;

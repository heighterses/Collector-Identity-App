// TODO: temporary raster cut from a design export (design/crop_assets.py).
// Replace with the designer's SVG.
import wordmark from '../../assets/oscill-wordmark.png';

const Logo = ({ onClick, className = '' }) => {
  const image = <img className="os-logo-img" src={wordmark} alt="OSCILL" width="87" height="26" />;
  return onClick ? (
    <button type="button" className={`os-logo ${className}`} onClick={onClick} aria-label="OSCILL home">
      {image}
    </button>
  ) : (
    <span className={`os-logo ${className}`}>{image}</span>
  );
};

export default Logo;

import { Button } from '../components/ui/index.js';

const ArtworkMissing = ({ onBack }) => (
  <section className="pg art-missing">
    <p className="pg-kicker">Artwork</p>
    <h1 className="pg-title">This work is not in your archive.</h1>
    <Button onClick={onBack}>Back to your archive</Button>
  </section>
);

export default ArtworkMissing;

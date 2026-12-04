import { Button } from '../components/ui/index.js';

const ArtworkMissing = ({ onBack }) => (
  <section className="pg art-missing">
    <p className="pg-kicker">Artwork · Not found</p>
    <h1 className="pg-title">This work is not in your archive.</h1>
    <p className="pg-lead">It may have been removed, or the link may be out of date.</p>
    <Button onClick={onBack}>Back to your archive</Button>
  </section>
);

export default ArtworkMissing;

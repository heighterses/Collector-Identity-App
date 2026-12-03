import { Button } from '../components/ui/index.js';

/** "Artwork Library — empty" frame. Home reuses it when there is no artwork. */
const LibraryEmpty = ({ kicker = 'Artwork · your private archive', onAdd }) => (
  <section className="pg empty">
    <div className="empty-intro">
      <p className="pg-kicker">{kicker}</p>
      <h1 className="empty-title">Your identity begins with something that moves you.</h1>
      <p className="empty-text">
        Your first artwork can be something you created, collected, encountered, saved, or simply
        cannot stop thinking about.
      </p>
    </div>
    <div className="empty-panel" aria-hidden="true">
      <p>A place for the work that stays with you.</p>
    </div>
    <div className="empty-action">
      <Button onClick={onAdd}>Add your first artwork</Button>
      <p>Held privately in your archive. Add one work when you are ready.</p>
    </div>
  </section>
);

export default LibraryEmpty;

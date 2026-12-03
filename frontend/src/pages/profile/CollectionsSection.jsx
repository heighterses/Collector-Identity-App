import { useEffect, useState } from 'react';
import { collections as collectionsApi } from '../../api.js';
import { ArtworkCard, Button, ChipGroup } from '../../components/ui/index.js';
import { statusOf, useReflections } from '../../utils/archive.js';
import { formatDate } from '../../utils/dateUtils.js';

const CollectionsSection = ({ artworks = [], currentUser, onNavigate }) => {
  const reflections = useReflections(artworks);
  const [list, setList] = useState([]);
  const [activeId, setActiveId] = useState('all');
  const [newName, setNewName] = useState('');
  const [organizing, setOrganizing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    collectionsApi.list()
      .then((d) => setList(d.collections || []))
      .catch(() => setError('Could not load collections.'));
  }, []);

  const activeCollection = list.find((c) => c.id === activeId) || null;

  const createCollection = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await collectionsApi.create(name);
      if (res?.collection) {
        setList((prev) => [...prev, res.collection]);
        setActiveId(res.collection.id);
        setOrganizing(true);
        setNewName('');
      }
    } catch (err) {
      setError(err.message || 'Could not create collection.');
    } finally {
      setBusy(false);
    }
  };

  const toggleMembership = async (artId) => {
    if (!activeCollection || busy) return;
    const isMember = activeCollection.artwork_ids?.includes(artId);
    setBusy(true);
    setError('');
    try {
      const res = isMember
        ? await collectionsApi.removeArtwork(activeCollection.id, artId)
        : await collectionsApi.addArtwork(activeCollection.id, artId);
      if (res?.collection) {
        setList((prev) => prev.map((c) => (c.id === activeCollection.id ? res.collection : c)));
      }
    } catch (err) {
      setError(err.message || 'Could not update collection.');
    } finally {
      setBusy(false);
    }
  };

  const chipOptions = [
    { value: 'all', label: `All works (${artworks.length})` },
    ...list.map((c) => ({ value: c.id, label: `${c.name} (${c.artwork_count})` })),
  ];

  // When organizing a specific collection, show all artworks so works can be added or removed.
  const visible = activeCollection && !organizing
    ? artworks.filter((a) => activeCollection.artwork_ids?.includes(a.id))
    : artworks;

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Your archive · Collections</p>
        <h1 className="pg-title">Collections</h1>
        <p className="pg-lead">Private groupings of works for your own study. Visible only to you.</p>
      </header>

      <form className="prof-col-create" onSubmit={createCollection}>
        <input
          className="os-input"
          placeholder="New collection name"
          aria-label="New collection name"
          maxLength={120}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button type="submit" disabled={!newName.trim() || busy}>Create collection</Button>
      </form>

      {error && <p className="pg-error" role="alert">{error}</p>}

      <div className="prof-col-chips">
        <ChipGroup
          ariaLabel="Filter by collection"
          options={chipOptions}
          value={activeId}
          onChange={(val) => { setActiveId(val); if (val === 'all') setOrganizing(false); }}
        />
      </div>

      {activeCollection && (
        <div className="prof-col-assign">
          <span className="pg-kicker">
            {activeCollection.name} · {activeCollection.artwork_count} {activeCollection.artwork_count === 1 ? 'work' : 'works'}
          </span>
          <Button
            variant={organizing ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setOrganizing((o) => !o)}
          >
            {organizing ? 'Done managing works' : 'Add or remove works'}
          </Button>
        </div>
      )}

      {artworks.length === 0 ? (
        <div className="prof-empty">
          <h2>No artworks yet</h2>
          <p>Add an artwork to your archive before grouping works into collections.</p>
          <Button onClick={() => onNavigate('add-artwork')}>Add artwork</Button>
        </div>
      ) : visible.length === 0 ? (
        <div className="prof-empty">
          <h2>No works in “{activeCollection?.name}”</h2>
          <p>Choose works from your archive to include in this collection.</p>
          <Button variant="outline" onClick={() => setOrganizing(true)}>Add works to this collection</Button>
        </div>
      ) : (
        <div className="prof-col-grid">
          {visible.map((art) => {
            const inSet = activeCollection?.artwork_ids?.includes(art.id);
            return (
              <ArtworkCard
                key={art.id}
                artwork={art}
                byline={`Added ${formatDate(art.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}`}
                status={statusOf(art, Boolean(reflections.byArtwork[art.id]), reflections.loading)}
                openLabel={organizing && activeCollection ? `Toggle ${art.title} in ${activeCollection.name}` : `Open ${art.title}`}
                pressed={organizing && activeCollection ? inSet : undefined}
                onOpen={() => (organizing && activeCollection ? toggleMembership(art.id) : onNavigate('artwork', art.id))}
                actions={
                  organizing && activeCollection && (
                    <Button
                      variant={inSet ? 'outline' : 'primary'}
                      size="sm"
                      disabled={busy}
                      onClick={() => toggleMembership(art.id)}
                    >
                      {inSet ? 'Remove' : 'Add to collection'}
                    </Button>
                  )
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CollectionsSection;

import { useEffect, useState } from 'react';
import { collections as collectionsApi } from '../api.js';
import LibraryEmpty from './LibraryEmpty.jsx';
import { ArtworkCard, Button, ChipGroup } from '../components/ui/index.js';
import { chipTraits, isIncluded, statusOf, useProfileData, useReflections } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

// The design filters by Created / Collected / Discovered, which the backend
// does not store yet. These are the existing reflection filters.
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'reflected', label: 'Reflected' },
  { value: 'awaiting', label: 'Awaiting' },
];

const SORTS = [
  { value: 'date-desc', label: 'Recently added' },
  { value: 'date-asc', label: 'Oldest first' },
  { value: 'title-asc', label: 'Title A–Z' },
  { value: 'title-desc', label: 'Title Z–A' },
  { value: 'recent-reflection', label: 'Recently interpreted' },
];

const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);

const SearchIcon = () => (
  <svg className="lib-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4.35-4.35" />
  </svg>
);

/** Private groupings of works. Moves to the Profile area when it is rebuilt. */
function useCollections() {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    collectionsApi.list().then((d) => setList(d.collections || [])).catch(() => {});
  }, []);

  const run = async (task, message) => {
    setBusy(true);
    setError('');
    try {
      await task();
      return true;
    } catch (err) {
      setError(err.message || message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = (name) => run(async () => {
    const result = await collectionsApi.create(name);
    if (result?.collection) setList((prev) => [...prev, result.collection]);
  }, 'Could not create the collection');

  const assign = (collectionId, artworkIds, action) => run(async () => {
    let latest = null;
    for (const artworkId of artworkIds) {
      const result = await collectionsApi[action](collectionId, artworkId);
      latest = result?.collection || latest;
    }
    if (latest) setList((prev) => prev.map((c) => (c.id === collectionId ? latest : c)));
  }, 'Could not update the collection');

  return { list, busy, error, create, assign };
}

const LibraryPage = ({ artworks, currentUser, onNavigate }) => {
  const reflections = useReflections(artworks);
  const profile = useProfileData(artworks);
  const sets = useCollections();

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date-desc');
  const [collectionId, setCollectionId] = useState('');
  const [organizing, setOrganizing] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [target, setTarget] = useState('');
  const [newName, setNewName] = useState('');

  if (!artworks.length) return <LibraryEmpty onAdd={() => onNavigate('add-artwork')} />;

  // Trait names per artwork, so a search such as "movement" finds works.
  const traitText = Object.fromEntries(
    (profile?.identities || []).map((i) => [i.artwork_id, chipTraits(i.traits).filter(isIncluded).map((t) => t.label).join(' ')]),
  );
  const collection = sets.list.find((c) => c.id === collectionId) || null;
  const needle = query.trim().toLowerCase();

  const visible = artworks
    .filter((a) => !collection || collection.artwork_ids?.includes(a.id))
    .filter((a) => {
      // While reflections load, show everything rather than an empty grid.
      if (filter === 'all' || reflections.loading) return true;
      return Boolean(reflections.byArtwork[a.id]) === (filter === 'reflected');
    })
    .filter((a) => !needle || [a.title, a.description, traitText[a.id]].join(' ').toLowerCase().includes(needle))
    .sort((a, b) => {
      if (sort === 'date-asc') return -byNewest(a, b);
      if (sort === 'title-asc') return (a.title || '').localeCompare(b.title || '');
      if (sort === 'title-desc') return (b.title || '').localeCompare(a.title || '');
      if (sort === 'recent-reflection') {
        const ra = reflections.byArtwork[a.id];
        const rb = reflections.byArtwork[b.id];
        if (ra && rb) return byNewest(ra, rb);
        if (ra || rb) return ra ? -1 : 1;
      }
      return byNewest(a, b);
    });

  const filtered = filter !== 'all' || needle !== '' || collection !== null;
  const clear = () => { setFilter('all'); setQuery(''); setCollectionId(''); };
  const count = filtered ? visible.length : artworks.length;
  const noun = filtered ? (count === 1 ? 'match' : 'matches') : (count === 1 ? 'work' : 'works');

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const assign = async (action) => {
    if (await sets.assign(target, [...selected], action)) setSelected(new Set());
  };
  const create = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (name && !sets.busy && await sets.create(name)) setNewName('');
  };

  const summary = [
    needle && `for “${query.trim()}”`,
    filter !== 'all' && FILTERS.find((f) => f.value === filter).label,
    collection?.name,
  ].filter(Boolean);

  return (
    <div className="pg lib">
      <header className="pg-head">
        <div>
          <p className="pg-kicker">Private archive · {count} {noun}</p>
          <h1 className="pg-title">Your archive</h1>
          <p className="pg-lead">Each work holds a reflection and contributes, quietly, to the Identity evolving around you.</p>
        </div>
        <Button onClick={() => onNavigate('add-artwork')}><span aria-hidden="true">+ </span>Add artwork</Button>
      </header>

      <div className="lib-tools">
        <ChipGroup ariaLabel="Reflection status" options={FILTERS} value={filter} onChange={setFilter} />
        <div className="lib-find">
          <div className="lib-search-wrap">
            <SearchIcon />
            <input
              type="search"
              className="os-input lib-search"
              placeholder="Search archive"
              aria-label="Search archive"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <label className="lib-sort">
            <span aria-hidden="true" className="lib-sort-icon">↑</span>
            <span aria-hidden="true" className="lib-sort-text">{SORTS.find((s) => s.value === sort).label}</span>
            <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="lib-sets">
        <select className="os-input lib-select" aria-label="Collection" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
          <option value="">All collections</option>
          {sets.list.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.artwork_count})</option>)}
        </select>
        <Button
          variant="text"
          aria-expanded={organizing}
          onClick={() => { setOrganizing((o) => !o); setSelected(new Set()); }}
        >
          {organizing ? 'Done organizing' : 'Organize collections'}
        </Button>
      </div>

      {organizing && (
        <div className="lib-organize">
          <form className="lib-organize-group" onSubmit={create}>
            <input className="os-input" placeholder="New collection name" aria-label="New collection name" maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} />
            <Button size="sm" type="submit" variant="outline" disabled={!newName.trim() || sets.busy}>Create</Button>
          </form>
          <div className="lib-organize-group">
            <span className="lib-organize-count" role="status">{selected.size} selected</span>
            <select className="os-input lib-select" aria-label="Collection to change" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose a collection…</option>
              {sets.list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Button size="sm" disabled={!target || !selected.size || sets.busy} onClick={() => assign('addArtwork')}>Add</Button>
            <Button size="sm" variant="outline" disabled={!target || !selected.size || sets.busy} onClick={() => assign('removeArtwork')}>Remove</Button>
          </div>
        </div>
      )}
      {sets.error && <p className="pg-error" role="alert">{sets.error}</p>}
      {reflections.failed && <p className="pg-error" role="alert">Reflection status could not be loaded.</p>}

      {filtered && (
        <div className="lib-summary">
          <span>Showing {visible.length} {visible.length === 1 ? 'work' : 'works'} {summary.join(' · ')}</span>
          <Button variant="text" onClick={clear}>Clear search and filters</Button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="lib-none">
          <h2>No matching artworks</h2>
          <p>Try a different word or filter.</p>
          <Button variant="outline" onClick={clear}>Clear search and filters</Button>
        </div>
      ) : (
        <ul className="lib-grid">
          {visible.map((art) => {
            const marked = selected.has(art.id);
            return (
              <li key={art.id}>
                <ArtworkCard
                  artwork={art}
                  byline={`Added ${formatDate(art.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}`}
                  status={statusOf(art, Boolean(reflections.byArtwork[art.id]), reflections.loading)}
                  openLabel={organizing ? `Select ${art.title}` : `Open ${art.title}`}
                  pressed={organizing ? marked : undefined}
                  onOpen={() => (organizing ? toggle(art.id) : onNavigate('artwork', art.id))}
                  overlay={organizing && <span className="lib-mark" aria-hidden="true">{marked ? 'Selected' : 'Select'}</span>}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default LibraryPage;

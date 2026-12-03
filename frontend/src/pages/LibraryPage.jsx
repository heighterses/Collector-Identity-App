import { useState } from 'react';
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

const LibraryPage = ({ artworks, currentUser, onNavigate }) => {
  const reflections = useReflections(artworks);
  const profile = useProfileData(artworks);

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date-desc');

  if (!artworks.length) return <LibraryEmpty onAdd={() => onNavigate('add-artwork')} />;

  // Trait names per artwork, so a search such as "movement" finds works.
  const traitText = Object.fromEntries(
    (profile?.identities || []).map((i) => [i.artwork_id, chipTraits(i.traits).filter(isIncluded).map((t) => t.label).join(' ')]),
  );
  const needle = query.trim().toLowerCase();

  const visible = artworks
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

  const filtered = filter !== 'all' || needle !== '';
  const clear = () => { setFilter('all'); setQuery(''); };
  const count = filtered ? visible.length : artworks.length;
  const noun = filtered ? (count === 1 ? 'match' : 'matches') : (count === 1 ? 'work' : 'works');

  const summary = [
    needle && `for “${query.trim()}”`,
    filter !== 'all' && FILTERS.find((f) => f.value === filter).label,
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
          {visible.map((art) => (
            <li key={art.id}>
              <ArtworkCard
                artwork={art}
                byline={`Added ${formatDate(art.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}`}
                status={statusOf(art, Boolean(reflections.byArtwork[art.id]), reflections.loading)}
                openLabel={`Open ${art.title}`}
                onOpen={() => onNavigate('artwork', art.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default LibraryPage;

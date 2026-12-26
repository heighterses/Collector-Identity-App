import { useEffect, useState } from 'react';
import { artwork as artworkApi } from '../api.js';
import LibraryEmpty from './LibraryEmpty.jsx';
import { ArtworkCard, Button, ChipGroup } from '../components/ui/index.js';
import { chipTraits, isIncluded, statusOf, useProfileData, useReflections } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

const RELATIONSHIP_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'created', label: 'Created' },
  { value: 'collected', label: 'Collected' },
  { value: 'discovered', label: 'Discovered' },
];

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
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

const LibraryPage = ({ artworks: artworksProp = [], currentUser, onNavigate }) => {
  const [fallbackArtworks, setFallbackArtworks] = useState([]);

  useEffect(() => {
    if (Array.isArray(artworksProp) && artworksProp.length > 0) {
      setFallbackArtworks([]);
      return undefined;
    }
    let cancelled = false;
    artworkApi.getMine()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.artworks)) {
          setFallbackArtworks(res.artworks);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [artworksProp]);

  const loadedArtworks = (Array.isArray(artworksProp) && artworksProp.length > 0)
    ? artworksProp
    : fallbackArtworks;

  const reflections = useReflections(loadedArtworks);
  const profile = useProfileData(loadedArtworks);

  const [relationshipFilter, setRelationshipFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date-desc');

  const totalWorks = loadedArtworks.length;
  if (totalWorks === 0) return <LibraryEmpty onAdd={() => onNavigate('add-artwork')} />;

  // Trait names per artwork, so a search such as "movement" finds works.
  const traitText = Object.fromEntries(
    (profile?.identities || []).map((i) => [i.artwork_id, chipTraits(i.traits).filter(isIncluded).map((t) => t.label).join(' ')]),
  );
  const needle = query.trim().toLowerCase();

  const visible = loadedArtworks
    .filter((a) => relationshipFilter === 'all' || (a.relationship || '').toLowerCase() === relationshipFilter)
    .filter((a) => {
      // While reflections load, show everything rather than an empty grid.
      if (statusFilter === 'all' || reflections.loading) return true;
      return Boolean(reflections.byArtwork[a.id]) === (statusFilter === 'reflected');
    })
    .filter((a) => !needle || [
      a.title,
      a.description,
      a.artist,
      a.year,
      a.where_encountered,
      a.relationship,
      traitText[a.id],
    ].filter(Boolean).join(' ').toLowerCase().includes(needle))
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

  const filtered = relationshipFilter !== 'all' || statusFilter !== 'all' || needle !== '';
  const clear = () => { setRelationshipFilter('all'); setStatusFilter('all'); setQuery(''); };
  const worksLabel = `${totalWorks} ${totalWorks === 1 ? 'work' : 'works'}`;

  const summary = [
    needle && `for “${query.trim()}”`,
    relationshipFilter !== 'all' && RELATIONSHIP_FILTERS.find((f) => f.value === relationshipFilter).label,
    statusFilter !== 'all' && STATUS_FILTERS.find((f) => f.value === statusFilter).label,
  ].filter(Boolean);

  return (
    <div className="pg lib">
      <header className="pg-head">
        <div>
          <p className="pg-kicker">Private archive · {worksLabel}</p>
          <h1 className="pg-title">Your archive</h1>
          <p className="pg-lead">Each work holds a reflection and contributes, quietly, to the Identity evolving around you.</p>
        </div>
        <Button onClick={() => onNavigate('add-artwork')}><span aria-hidden="true">+ </span>Add artwork</Button>
      </header>

      <div className="lib-tools">
        <ChipGroup ariaLabel="Filter by relationship" options={RELATIONSHIP_FILTERS} value={relationshipFilter} onChange={setRelationshipFilter} />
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
            <span aria-hidden="true" className="lib-sort-icon">◇</span>
            <span aria-hidden="true" className="lib-sort-text">{STATUS_FILTERS.find((s) => s.value === statusFilter).label}</span>
            <select aria-label="Filter by reflection status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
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
                artist={art.artist}
                year={art.year}
                relationship={art.relationship}
                byline={art.artist || art.year ? undefined : `Added ${formatDate(art.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}`}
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

import { useEffect, useMemo, useState } from 'react';
import { identity as identityApi, timeline as timelineApi } from '../api.js';
import { ArtworkImage, Button, OscillLoader } from '../components/ui/index.js';
import { slugifyTrait } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';
import historyHero from '../assets/images/history-hero.webp';

function eventYear(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : String(d.getFullYear());
}

function eventMonthYear(iso, timezone = 'UTC', locale = 'en') {
  if (!iso) return 'Undated';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Undated';
  try {
    const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: timezone }).format(d);
    return `${month.toUpperCase()} · ${d.getFullYear()}`;
  } catch {
    return String(d.getFullYear());
  }
}

const IdentityHistoryPage = ({ artworks = [], currentUser, onNavigate }) => {
  const [timelineData, setTimelineData] = useState(null);
  const [changesData, setChangesData] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState('all');

  const tz = currentUser?.timezone || 'UTC';
  const lang = currentUser?.language || 'en';
  const date = (val) => formatDate(val, tz, lang);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      timelineApi.get().catch(() => null),
      timelineApi.getChanges().catch(() => null),
      identityApi.getProfileData().catch(() => null),
    ]).then(([tl, chg, prof]) => {
      if (cancelled) return;
      setTimelineData(tl);
      setChangesData(chg);
      setProfileData(prof);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [artworks.length]);

  const artworksById = useMemo(
    () => Object.fromEntries(artworks.map((a) => [a.id, a])),
    [artworks],
  );

  const events = timelineData?.events || [];
  const summary = timelineData?.summary || null;

  const years = useMemo(() => {
    const set = new Set();
    events.forEach((e) => {
      const y = eventYear(e.date);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [events]);

  // Default to the most recent year when only one year exists, or 'all' when multiple exist.
  useEffect(() => {
    if (years.length === 1) {
      setSelectedYear(years[0]);
    } else if (selectedYear !== 'all' && !years.includes(selectedYear)) {
      setSelectedYear('all');
    }
  }, [years]);

  const filteredEvents = useMemo(() => {
    const list = selectedYear === 'all'
      ? events
      : events.filter((e) => eventYear(e.date) === selectedYear);
    return [...list].reverse(); // newest first for editorial reading
  }, [events, selectedYear]);

  // Chronological trait progression chain (earliest -> latest distinct confirmed traits).
  const traitChain = useMemo(() => {
    const ordered = [];
    const seen = new Set();
    events.forEach((e) => {
      (e.traits_snapshot || []).forEach((label) => {
        if (label && !seen.has(label)) {
          seen.add(label);
          ordered.push(label);
        }
      });
    });
    if (!ordered.length && profileData?.patterns?.traits?.length) {
      profileData.patterns.traits.forEach(([label]) => {
        if (label && !seen.has(label)) {
          seen.add(label);
          ordered.push(label);
        }
      });
    }
    return ordered.slice(0, 5);
  }, [events, profileData]);

  const activeYearLabel = selectedYear === 'all'
    ? (years.length > 1 ? `${years[years.length - 1]}–${years[0]}` : (years[0] || new Date().getFullYear()))
    : selectedYear;
  const traitStatesByLabel = profileData?.trait_states_by_label || {};

  return (
    <div className="idh-page">
      {/* ── Section 1: Hero ────────────────────────────────────── */}
      <section className="idh-hero">
        <div className="pg idh-hero-inner">
          <button
            type="button"
            className="idh-back"
            onClick={() => onNavigate('identity')}
          >
            ← Back to current Identity
          </button>
          <h1 className="idh-title">How has my taste evolved?</h1>
          <p className="idh-sub">
            OSCILL proposes patterns rather than a fixed identity. Traits may emerge,
            persist, or fade as you add more artwork and confirm or correct what feels true.
          </p>
          <div className="idh-mobile-photo" aria-hidden="true">
            <img src={historyHero} alt="" loading="lazy" />
          </div>
          <div className="idh-hero-actions">
            <Button variant="outline" onClick={() => onNavigate('archives-timeline')}>
              Snapshots &amp; notes in Timeline →
            </Button>
            <Button variant="text" onClick={() => onNavigate('archives-compare')}>
              Compare saved versions →
            </Button>
          </div>
        </div>
      </section>

      {/* ── Section 2: Trait Progression Chain ─────────────────── */}
      {traitChain.length > 0 && (
        <section className="pg idh-chain-section">
          <p className="pg-kicker">A language taking shape · {activeYearLabel}</p>
          <ol className="idh-chain" aria-label="Chronological trait progression">
            {traitChain.map((trait, idx) => {
              const meta = traitStatesByLabel[trait.toLowerCase()];
              const slug = meta?.slug || slugifyTrait(trait);
              return (
                <li key={trait} className="idh-chain-item">
                  {idx > 0 && (
                    <>
                      <span className="idh-chain-arrow idh-chain-arrow--desktop" aria-hidden="true">→</span>
                      <span className="idh-chain-arrow idh-chain-arrow--mobile" aria-hidden="true">↑</span>
                    </>
                  )}
                  <button
                    type="button"
                    className="idh-chain-btn"
                    title={meta?.reason || `Open ${trait} detail`}
                    onClick={() => onNavigate('identity-trait', slug)}
                  >
                    <span className="idh-chain-label">{trait}</span>
                    {meta?.state && <span className="idh-chain-state">{meta.state}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* ── Section 3: Year Filter + Vertical Spine Timeline ───── */}
      <section className="idh-timeline-wrap">
        <div className="pg id-section">
          <div className="idh-timeline-head">
            <div>
              <p className="pg-kicker">Identity history</p>
              <h2>A history coming into focus.</h2>
            </div>
            {years.length > 0 && (
              <div className="idh-years" role="tablist" aria-label="Filter history by year">
                {years.length > 1 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedYear === 'all'}
                    className={`idh-year-btn${selectedYear === 'all' ? ' idh-year-btn--active' : ''}`}
                    onClick={() => setSelectedYear('all')}
                  >
                    All
                  </button>
                )}
                {years.map((y) => (
                  <button
                    key={y}
                    type="button"
                    role="tab"
                    aria-selected={selectedYear === y}
                    className={`idh-year-btn${selectedYear === y ? ' idh-year-btn--active' : ''}`}
                    onClick={() => setSelectedYear(y)}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}
          </div>

          {summary && summary.total_events > 0 && (
            <dl className="idh-summary">
              <div>
                <dt>Recorded readings</dt>
                <dd>{summary.total_events}</dd>
              </div>
              <div>
                <dt>Notable shifts</dt>
                <dd>{summary.identity_shifts ?? 0}</dd>
              </div>
              {summary.most_stable_trait && (
                <div>
                  <dt>Most consistent trait</dt>
                  <dd>{summary.most_stable_trait}</dd>
                </div>
              )}
              {changesData?.emerging_traits?.length > 0 && (
                <div>
                  <dt>Emerging</dt>
                  <dd>{changesData.emerging_traits.slice(0, 2).join(' · ')}</dd>
                </div>
              )}
            </dl>
          )}

          {loading ? (
            <div className="os-page-loader">
              <OscillLoader size="sm" label="Loading your identity history" />
              <p className="id-quiet">Loading your identity history…</p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="idh-empty">
              <h3>No history recorded yet.</h3>
              <p className="id-quiet">
                Your identity history begins once your first artwork reflection generates an identity reading,
                or when you save a version snapshot in Timeline.
              </p>
              <div className="id-head-actions">
                <Button arrow onClick={() => onNavigate(artworks.length ? 'my-artwork' : 'add-artwork')}>
                  {artworks.length ? 'Open your archive' : 'Add your first artwork'}
                </Button>
                <Button variant="outline" onClick={() => onNavigate('archives-timeline')}>
                  Open Timeline
                </Button>
              </div>
            </div>
          ) : (
            <ol className="idh-spine">
              {filteredEvents.map((ev, idx) => {
                const matchedArt = ev.artwork_id ? artworksById[ev.artwork_id] : null;
                const isSaved = ev.event_type === 'saved_version';
                const eventKey = ev.id || `${ev.template_id || 'ev'}-${ev.date || idx}-${idx}`;
                return (
                  <li key={eventKey} className="idh-node">
                    <div className="idh-node-date">
                      <span>{eventMonthYear(ev.date, tz, lang)}</span>
                    </div>
                    <div className="idh-node-rail" aria-hidden="true">
                      <span className={`idh-node-dot${isSaved ? ' idh-node-dot--saved' : ''}`} />
                    </div>
                    <article className="idh-card">
                      {matchedArt && (
                        <button
                          type="button"
                          className="idh-card-art"
                          onClick={() => onNavigate('artwork', matchedArt.id)}
                          aria-label={`Open ${matchedArt.title || 'contributing artwork'}`}
                        >
                          <ArtworkImage artwork={matchedArt} />
                        </button>
                      )}
                      <div className="idh-card-body">
                        <p className="pg-kicker">
                          {isSaved
                            ? `Saved snapshot · v${ev.version || 1}`
                            : `Artwork reflection · v${ev.version || 1}`}
                          {ev.date ? ` · ${date(ev.date)}` : ''}
                        </p>
                        <h3>{matchedArt?.title || ev.title}</h3>
                        {ev.summary && <p className="idh-card-summary">{ev.summary}</p>}
                        {ev.traits_snapshot?.length > 0 && (
                          <ul className="idh-card-traits">
                            {ev.traits_snapshot.map((t) => {
                              const meta = traitStatesByLabel[t.toLowerCase()];
                              const slug = meta?.slug || slugifyTrait(t);
                              return (
                                <li key={t}>
                                  <button
                                    type="button"
                                    className="idh-trait-btn"
                                    title={meta?.reason || `Open ${t} detail`}
                                    onClick={() => onNavigate('identity-trait', slug)}
                                  >
                                    <span>{t}</span>
                                    {meta?.state && <span className="idh-trait-state"> · {meta.state}</span>}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        <div className="idh-card-actions">
                          {matchedArt && (
                            <Button variant="text" onClick={() => onNavigate('artwork', matchedArt.id)}>
                              Open contributing artwork →
                            </Button>
                          )}
                          {isSaved && (
                            <Button variant="text" onClick={() => onNavigate('archives-timeline')}>
                              View notes in Timeline →
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>

      {/* ── Section 4: Bottom Return CTA ───────────────────────── */}
      <section className="pg id-section idh-footer-cta">
        <p className="pg-kicker">Identity, still in progress</p>
        <h2>Return to what OSCILL is learning now.</h2>
        <div className="id-head-actions">
          <Button variant="outline" onClick={() => onNavigate('identity')}>
            ← Back to current Identity
          </Button>
          <Button variant="text" onClick={() => onNavigate('archives-timeline')}>
            Open Timeline →
          </Button>
          <Button variant="text" onClick={() => onNavigate('archives-compare')}>
            Compare saved versions →
          </Button>
        </div>
      </section>
    </div>
  );
};

export default IdentityHistoryPage;

import { useEffect, useMemo, useRef, useState } from 'react';
import { artwork as artworkApi, identity as identityApi, timeline as timelineApi } from '../api.js';
import Snackbar from '../components/identity/Snackbar.jsx';
import { ArtworkImage, Button, OscillLoader } from '../components/ui/index.js';
import { artworkKey, chipTraits, includedLabels, isIncluded, slugifyTrait, throughLine } from '../utils/archive.js';
import { formatDate } from '../utils/dateUtils.js';

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const typeOf = (t) => t.trait_type || t.type;

function groupTraits(traits = []) {
  const core = traits.find((t) => typeOf(t) === 'text' && t.label === 'Core Identity');
  const chips = traits.filter((t) => typeOf(t) === 'chip');
  const sliders = traits.filter((t) => typeOf(t) === 'slider');
  return { core, chips, sliders };
}

function formatArchiveSpan(artworks = [], timezone = 'UTC', locale = 'en') {
  const dates = artworks
    .map((a) => (a.created_at ? new Date(a.created_at) : null))
    .filter((d) => d && !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b);

  if (!dates.length) return 'Archive in progress';
  const earliest = dates[0];
  const diffDays = Math.max(0, Math.floor((Date.now() - earliest.getTime()) / (1000 * 60 * 60 * 24)));
  if (diffDays >= 60) {
    const months = Math.max(2, Math.round(diffDays / 30));
    return `${months} months of exploration`;
  }
  try {
    const since = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: timezone }).format(earliest);
    return `Since ${since}`;
  } catch {
    return `Since ${earliest.getFullYear()}`;
  }
}

function findArtworkForLabels(labels, identities, artworksById) {
  for (const label of labels) {
    const match = identities.find((idn) =>
      chipTraits(idn.traits).some((t) => isIncluded(t) && t.label === label)
    );
    if (match?.artwork_id && artworksById[match.artwork_id]) {
      return artworksById[match.artwork_id];
    }
  }
  return null;
}

function SliderRow({ trait, onCommit }) {
  const numeric = parseFloat(trait.value);
  const initial = Number.isFinite(numeric) ? numeric : 0;
  const [localVal, setLocalVal] = useState(initial);
  const committed = useRef(false);
  const max = 10;

  useEffect(() => {
    const next = parseFloat(trait.value);
    setLocalVal(Number.isFinite(next) ? next : 0);
  }, [trait.value]);

  const commit = (val = localVal) => {
    if (committed.current) return;
    committed.current = true;
    setTimeout(() => { committed.current = false; }, 100);
    onCommit(trait.id, { value: String(val) });
  };

  const label = (trait.label || '').replace(' (ML)', '').replace('(ML)', '').trim();
  const pct = Math.min(Math.max((localVal / max) * 100, 0), 100);

  return (
    <div className="id-slider-card">
      <div className="id-slider-head">
        <span className="id-slider-label">{label}</span>
        <span className="id-slider-val">
          {localVal.toFixed(1)}<span className="id-slider-max">/{max}</span>
        </span>
      </div>
      <div className="id-slider-track">
        <div className="id-slider-fill" style={{ width: `${pct}%` }} />
        <input
          type="range"
          min="0"
          max={max}
          step="0.1"
          value={localVal}
          onChange={(e) => setLocalVal(parseFloat(e.target.value))}
          onMouseUp={() => commit(localVal)}
          onTouchEnd={() => commit(localVal)}
          onKeyUp={() => commit(localVal)}
          className="id-slider-input"
          aria-label={`Adjust ${label}`}
        />
      </div>
    </div>
  );
}

const IdentityPage = ({ artworks: artworksProp = [], artworkId, currentUser, onNavigate }) => {
  const [allArtworks, setAllArtworks] = useState(artworksProp);
  const [activeArtworkId, setActiveArtworkId] = useState(artworkId || artworksProp[0]?.id || null);
  const [profileData, setProfileData] = useState(null);
  const [changesData, setChangesData] = useState(null);
  const [template, setTemplate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [exporting, setExporting] = useState(false);

  const tz = currentUser?.timezone || 'UTC';
  const lang = currentUser?.language || 'en';
  const date = (val) => formatDate(val, tz, lang);

  // Keep artworks synced with App state, falling back to getMine if opened directly.
  useEffect(() => {
    if (artworksProp.length > 0) {
      setAllArtworks(artworksProp);
      setActiveArtworkId((prev) => {
        if (artworkId && artworksProp.some((a) => a.id === artworkId)) return artworkId;
        if (prev && artworksProp.some((a) => a.id === prev)) return prev;
        return artworksProp[0]?.id || null;
      });
      return;
    }
    let cancelled = false;
    artworkApi.getMine()
      .then((res) => {
        if (cancelled) return;
        const list = res?.artworks || [];
        setAllArtworks(list);
        setActiveArtworkId(artworkId || list[0]?.id || null);
      })
      .catch(() => {
        if (!cancelled) setAllArtworks([]);
      });
    return () => { cancelled = true; };
  }, [artworksProp, artworkId]);

  // Fetch whole-collection profile data & change trends.
  const refreshProfile = async () => {
    try {
      const [prof, chg] = await Promise.all([
        identityApi.getProfileData().catch(() => null),
        timelineApi.getChanges().catch(() => null),
      ]);
      if (prof) setProfileData(prof);
      if (chg) setChangesData(chg);
    } catch {
      // handled per-request
    }
  };

  const artworksSig = artworkKey(allArtworks);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      identityApi.getProfileData().catch(() => null),
      timelineApi.getChanges().catch(() => null),
    ]).then(([prof, chg]) => {
      if (cancelled) return;
      setProfileData(prof);
      setChangesData(chg);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [artworksSig]);

  // Fetch active artwork's editable template.
  useEffect(() => {
    if (!activeArtworkId) {
      setTemplate(null);
      return;
    }
    let cancelled = false;
    identityApi.getTemplate(activeArtworkId)
      .then((json) => {
        if (cancelled) return;
        if (json?.traits?.length > 0) {
          setTemplate(json);
          return;
        }
        // Fallback to another artwork that has a template if current one has none.
        const idx = allArtworks.findIndex((a) => a.id === activeArtworkId);
        const fallbackId = profileData?.identities?.find((i) => i.artwork_id && i.traits?.length)?.artwork_id;
        if (fallbackId && fallbackId !== activeArtworkId) {
          setActiveArtworkId(fallbackId);
        } else if (idx >= 0 && allArtworks[idx + 1]) {
          setTemplate(null);
        } else {
          setTemplate(null);
        }
      })
      .catch(() => {
        if (!cancelled) setTemplate(null);
      });
    return () => { cancelled = true; };
  }, [activeArtworkId, allArtworks.length]);

  const handleTraitUpdate = async (traitId, updates) => {
    try {
      const updated = await identityApi.updateTrait(traitId, updates);
      setTemplate((prev) => (prev ? {
        ...prev,
        traits: prev.traits.map((t) => (t.id === traitId ? { ...t, ...updated } : t)),
      } : prev));
      refreshProfile();
    } catch {
      // silent failure — keep UI consistent
    }
  };

  const handleSaveVersion = async () => {
    if (saving || !template?.template_id) return;
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await identityApi.saveVersion(template.template_id);
      setSavedMsg('Snapshot saved to Timeline.');
      setSavedAt(res?.version?.created_at || new Date().toISOString());
      setTimeout(() => setSavedMsg(''), 4000);
    } catch {
      setSavedMsg('Could not save snapshot.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const result = await identityApi.exportSummary();
      const dateStamp = (result.exported_at || new Date().toISOString()).slice(0, 10);
      downloadJson(result, `identity-summary-${dateStamp}.json`);
    } catch {
      // silent
    } finally {
      setExporting(false);
    }
  };

  const artworksById = useMemo(
    () => Object.fromEntries(allArtworks.map((a) => [a.id, a])),
    [allArtworks],
  );

  const identities = profileData?.identities || [];
  const keptSet = useMemo(() => {
    const base = includedLabels(identities);
    if (template?.traits?.length) {
      chipTraits(template.traits).filter(isIncluded).forEach((t) => base.add(t.label));
    }
    return base;
  }, [identities, template]);

  const keep = (labels = []) => labels.filter((l) => keptSet.has(l));

  const traitStates = profileData?.trait_states || [];
  const traitStatesByLabel = profileData?.trait_states_by_label || {};

  // Build truthful stepped 5-state maturity tiers (Fading, Early, Emerging, Strengthening, Persistent)
  // from backend trait_states, falling back gracefully to legacy dynamics if needed.
  const tiers = useMemo(() => {
    if (traitStates.length > 0) {
      const TIER_DEFS = [
        ['Fading', 'fading', 'Fading · less present lately', 'Fading', 'Present in earlier works, quieter in recent additions.'],
        ['Early', 'early', 'Early · first signals', 'Early', 'First noticed in a recent artwork — still provisional.'],
        ['Emerging', 'emerging', 'Emerging · newer patterns', 'Emerging', 'Beginning to repeat or affirmed by your feedback.'],
        ['Strengthening', 'strengthening', 'Strengthening · gaining presence', 'Strengthening', 'Growing stronger across your recent works.'],
        ['Persistent', 'persistent', 'Persistent · stable base', 'Persistent', 'Consistently present across your archive.'],
      ];

      const list = [];
      for (const [stateName, key, kicker, short, caption] of TIER_DEFS) {
        const matching = traitStates.filter(
          (ts) => ts.state === stateName && (stateName === 'Fading' ? true : ts.is_confirmed !== false),
        );
        if (!matching.length) continue;
        const picked = matching.slice(0, 5);
        const labels = picked.map((m) => (m.label || '').replace(' (ML)', '').replace('(ML)', '').trim());
        const art = picked
          .map((m) => (m.latest_artwork_id ? artworksById[m.latest_artwork_id] : null))
          .find(Boolean) || findArtworkForLabels(labels, identities, artworksById);
        list.push({
          key,
          kicker,
          short,
          caption,
          traits: labels,
          items: picked,
          art,
        });
      }
      if (list.length) return list;
    }

    const persistent = keep(profileData?.dynamics?.persistent || []);
    const fading = keep(profileData?.dynamics?.fading || []);
    const emergingRaw = keep(profileData?.dynamics?.emerging || []);

    const persistentSet = new Set(persistent);
    const increasingLabels = (changesData?.intensity_trends || [])
      .filter((t) => t.direction === 'increasing')
      .map((t) => t.trait);
    const multiWorkLabels = (profileData?.patterns?.traits || [])
      .filter(([, count]) => count >= 2)
      .map(([label]) => label);
    const strengthening = Array.from(new Set([...increasingLabels, ...multiWorkLabels]))
      .filter((l) => keptSet.has(l) && !persistentSet.has(l))
      .slice(0, 4);
    const strengtheningSet = new Set(strengthening);

    const emerging = emergingRaw.filter((l) => !persistentSet.has(l) && !strengtheningSet.has(l));
    const earlySignals = Array.from(keptSet).slice(0, 5);

    const list = [];
    if (fading.length) {
      list.push({
        key: 'fading',
        kicker: 'Fading · less present lately',
        short: 'Fading',
        caption: 'Present in earlier works, quieter in recent additions.',
        traits: fading.slice(0, 4),
        items: [],
        art: findArtworkForLabels(fading, identities, artworksById),
      });
    }
    if (emerging.length) {
      list.push({
        key: 'emerging',
        kicker: 'Emerging · newer signals',
        short: 'Emerging',
        caption: 'Newer language appearing in your recent reflections.',
        traits: emerging.slice(0, 4),
        items: [],
        art: findArtworkForLabels(emerging, identities, artworksById),
      });
    } else if (!persistent.length && !strengthening.length && earlySignals.length) {
      list.push({
        key: 'early',
        kicker: 'Early · first signals',
        short: 'Early',
        caption: 'Drawn from your first reflected artwork.',
        traits: earlySignals,
        items: [],
        art: allArtworks[0] || null,
      });
    }
    if (strengthening.length) {
      list.push({
        key: 'strengthening',
        kicker: 'Strengthening · gaining presence',
        short: 'Strengthening',
        caption: 'Appearing across multiple works in your archive.',
        traits: strengthening,
        items: [],
        art: findArtworkForLabels(strengthening, identities, artworksById),
      });
    }
    if (persistent.length) {
      list.push({
        key: 'persistent',
        kicker: 'Persistent · stable base',
        short: 'Persistent',
        caption: 'Consistently present across your reflections.',
        traits: persistent.slice(0, 5),
        items: [],
        art: findArtworkForLabels(persistent, identities, artworksById),
      });
    }
    return list;
  }, [traitStates, profileData, changesData, keptSet, identities, artworksById, allArtworks]);

  const { core, chips, sliders } = groupTraits(template?.traits || []);
  const coreStatement = core?.value?.trim()
    || throughLine(identities.flatMap((i) => i.traits || []));

  const emotions = (profileData?.patterns?.emotions || []).slice(0, 6);
  const themes = (profileData?.patterns?.themes || []).slice(0, 6);
  const newTraits = keep(profileData?.trend?.new_traits || []);
  const droppedTraits = profileData?.trend?.dropped_traits || [];
  const leadInsight = (profileData?.insights || [])[0] || null;

  // Contributing artworks: artworks that have an identity template, falling back to recent artworks.
  const contributingArtworks = useMemo(() => {
    const byTemplate = identities
      .map((idn) => {
        const art = artworksById[idn.artwork_id];
        if (!art) return null;
        const confirmed = chipTraits(idn.traits).filter(isIncluded).map((t) => t.label);
        return { art, traits: confirmed };
      })
      .filter(Boolean);

    if (byTemplate.length) return byTemplate.slice(0, 3);
    return allArtworks.slice(0, 3).map((art) => ({ art, traits: [] }));
  }, [identities, artworksById, allArtworks]);

  const latestContributing = contributingArtworks[0]?.art || allArtworks[0] || null;
  const hasAnyIdentity = Boolean(coreStatement || tiers.length || chips.length || sliders.length);

  if (loading && !profileData && !template) {
    return (
      <div className="id-page">
        <section className="pg id-section">
          <p className="pg-kicker">Current identity overview</p>
          <div className="os-page-loader">
            <OscillLoader size="md" label="Reading your archive" />
            <p className="id-quiet">Reading your archive…</p>
          </div>
        </section>
      </div>
    );
  }

  if (!allArtworks.length || !hasAnyIdentity) {
    return (
      <div className="id-page">
        <section className="pg id-empty">
          <p className="pg-kicker">Current identity overview</p>
          <h1>Your identity is waiting for a first reading.</h1>
          <p className="id-quiet">
            {allArtworks.length > 0
              ? `You have ${allArtworks.length} artwork${allArtworks.length === 1 ? '' : 's'} in your archive. Open an artwork to generate its reflection and build your Identity.`
              : 'Add an artwork and generate a reflection to begin shaping your Identity.'}
          </p>
          <div className="id-head-actions">
            <Button arrow onClick={() => onNavigate(allArtworks.length ? 'my-artwork' : 'add-artwork')}>
              {allArtworks.length ? 'Open your archive' : 'Add your first artwork'}
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="id-page">
      {/* ── Section 1: Overview Header ─────────────────────────── */}
      <section className="pg id-head-section">
        <div className="id-head">
          <div className="id-head-copy">
            <p className="pg-kicker">Current identity overview</p>
            <h1>What is OSCILL learning about me through the art I respond to?</h1>
            <p className="id-lead">
              OSCILL proposes patterns based on the artwork you add and the feedback you give.
              Your confirmations and corrections continue to reshape this evolving Identity.
            </p>
            <div className="id-head-actions">
              <Button variant="outline" arrow onClick={() => onNavigate('identity-history')}>
                View Identity History
              </Button>
              {template?.template_id && (
                <Button variant="text" onClick={handleSaveVersion} disabled={saving}>
                  {saving ? 'Saving…' : 'Save snapshot'}
                </Button>
              )}
              <Button variant="text" onClick={handleExport} disabled={exporting}>
                {exporting ? 'Exporting…' : 'Export summary'}
              </Button>
            </div>
            {savedMsg && <p className="id-saved-msg">{savedMsg}</p>}
          </div>
          <aside className="id-stats" aria-label="Archive summary">
            <div className="id-stat">
              <span className="id-stat-val">
                {allArtworks.length} {allArtworks.length === 1 ? 'artwork' : 'artworks'}
              </span>
              <span className="id-stat-sub">{formatArchiveSpan(allArtworks, tz, lang)}</span>
            </div>
          </aside>
        </div>
      </section>

      {/* ── Section 2: Stepped Trait Maturity Stack on Dot-Grid ── */}
      {tiers.length > 0 && (
        <section className="id-pyramid-wrap">
          <div className="pg id-section">
            <div
              className={`id-pyramid${tiers.length > 1 ? ' id-pyramid--sticky' : ''}`}
              style={{ '--tier-count': tiers.length }}
              role="list"
              aria-label="Trait maturity tiers"
            >
              {tiers.map((tier, idx) => {
                // Progressive centered widths from narrower earlier tiers in back to 100% frontmost tier.
                const stepsFromFront = tiers.length - 1 - idx;
                const isFront = idx === tiers.length - 1;
                const leadItem = tier.items?.[0] || traitStatesByLabel[(tier.traits[0] || '').toLowerCase()];
                return (
                  <article
                    key={tier.key}
                    role="listitem"
                    className="id-tier"
                    data-front={isFront ? 'true' : undefined}
                    style={{
                      '--tier-index': idx,
                      '--steps-from-front': stepsFromFront,
                    }}
                  >
                    <div className="id-tier-body">
                      <p className="pg-kicker id-tier-kicker">{tier.kicker}</p>
                      <p className="id-tier-traits">
                        {tier.traits.map((label, i) => {
                          const meta = tier.items?.find((m) => m.label === label)
                            || traitStatesByLabel[label.toLowerCase()];
                          const slug = meta?.slug || slugifyTrait(label);
                          return (
                            <span key={label}>
                              {i > 0 && <span className="id-tier-dot" aria-hidden="true"> · </span>}
                              <button
                                type="button"
                                className="id-tier-link"
                                title={meta?.reason || `Open ${label} detail`}
                                onClick={() => onNavigate('identity-trait', slug)}
                              >
                                {label}
                              </button>
                            </span>
                          );
                        })}
                      </p>
                      <p className="id-tier-caption">
                        {leadItem?.reason || tier.caption}
                      </p>
                    </div>
                    {tier.art && (
                      <button
                        type="button"
                        className="id-tier-thumb"
                        onClick={() => onNavigate('artwork', tier.art.id)}
                        aria-label={`Open ${tier.art.title || 'contributing artwork'}`}
                      >
                        <ArtworkImage artwork={tier.art} />
                      </button>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="id-maturity-index" aria-label="Trait maturity index">
              <p className="pg-kicker">Trait maturity index</p>
              <dl className="id-index-list">
                {tiers.map((tier) => (
                  <div key={tier.key} className="id-index-row">
                    <dt>{tier.short}</dt>
                    <dd>{tier.traits.length} {tier.traits.length === 1 ? 'trait' : 'traits'}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      )}

      {/* ── Section 3: Through-Line, Themes/Emotions & Trait Controls ── */}
      <section className="pg id-section id-controls">
        {coreStatement && (
          <div className="id-throughline">
            <p className="pg-kicker">The through-line</p>
            <blockquote>“{coreStatement}”</blockquote>
          </div>
        )}

        {(themes.length > 0 || emotions.length > 0) && (
          <div className="id-signals-grid">
            {themes.length > 0 && (
              <div className="id-signal-block">
                <p className="pg-kicker">Recurring themes</p>
                <ul className="id-tag-list">
                  {themes.map(([label, count]) => (
                    <li key={label}>
                      <button
                        type="button"
                        className="id-tag-btn"
                        onClick={() => onNavigate('identity-trait', slugifyTrait(label))}
                      >
                        <span>{label}</span>
                        {count > 1 && <span className="id-tag-count">{count}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {emotions.length > 0 && (
              <div className="id-signal-block">
                <p className="pg-kicker">Emotional register</p>
                <ul className="id-tag-list">
                  {emotions.map(([label, count]) => (
                    <li key={label}>
                      <button
                        type="button"
                        className="id-tag-btn"
                        onClick={() => onNavigate('identity-trait', slugifyTrait(label))}
                      >
                        <span>{label}</span>
                        {count > 1 && <span className="id-tag-count">{count}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {(chips.length > 0 || sliders.length > 0) && (
          <div className="id-adjust">
            <div className="id-adjust-head">
              <div>
                <p className="pg-kicker">Confirm or adjust traits</p>
                <h2>Shape what OSCILL keeps for each artwork.</h2>
              </div>
              {allArtworks.length > 1 && (
                <div className="id-art-tabs" role="tablist" aria-label="Select artwork template">
                  {allArtworks.map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      role="tab"
                      aria-selected={activeArtworkId === art.id}
                      className={`id-art-tab${activeArtworkId === art.id ? ' id-art-tab--active' : ''}`}
                      onClick={() => setActiveArtworkId(art.id)}
                    >
                      {art.title || 'Untitled'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {chips.length > 0 && (
              <div className="id-chip-block">
                <p className="id-quiet">Tap a trait to confirm or set it aside, or open ↗ for its full detail page.</p>
                <div className="id-chip-list">
                  {chips.map((t) => {
                    const active = isIncluded(t);
                    const meta = traitStatesByLabel[(t.label || '').toLowerCase()];
                    const slug = t.slug || meta?.slug || slugifyTrait(t.label);
                    return (
                      <div key={t.id} className={`id-chip-wrap${active ? ' id-chip-wrap--active' : ''}`}>
                        <button
                          type="button"
                          className={`id-chip${active ? ' id-chip--active' : ''}`}
                          aria-pressed={active}
                          title={t.reason || meta?.reason || ''}
                          onClick={() =>
                            handleTraitUpdate(t.id, {
                              value: active ? 'false' : '1.0',
                              is_confirmed: !active,
                            })
                          }
                        >
                          <span className="id-chip-dot" aria-hidden="true">•</span>
                          <span>{t.label}</span>
                          {(t.state || meta?.state) && (
                            <span className="id-chip-state">{t.state || meta?.state}</span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="id-chip-open"
                          aria-label={`Open ${t.label} detail`}
                          title={`Open ${t.label} detail`}
                          onClick={() => onNavigate('identity-trait', slug)}
                        >
                          ↗
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {sliders.length > 0 && (
              <div className="id-slider-block">
                <p className="pg-kicker">Trait dimensions</p>
                <div className="id-slider-grid">
                  {[...sliders]
                    .sort((a, b) => (parseFloat(b.value) || 0) - (parseFloat(a.value) || 0))
                    .slice(0, 6)
                    .map((t) => (
                      <SliderRow key={t.id} trait={t} onCommit={handleTraitUpdate} />
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Section 4: Recent Identity Shifts ──────────────────── */}
      <section className="pg id-section id-shifts">
        <div className="id-shifts-grid">
          {latestContributing && (
            <button
              type="button"
              className="id-shift-art"
              onClick={() => onNavigate('artwork', latestContributing.id)}
              aria-label={`Open ${latestContributing.title || 'latest artwork'}`}
            >
              <ArtworkImage artwork={latestContributing} />
            </button>
          )}
          <div className="id-shift-copy">
            <p className="pg-kicker">Recent identity shifts</p>
            {identities.length < 2 ? (
              <>
                <h2>No cross-work shift yet.</h2>
                <p className="id-quiet">
                  Add a second reflected artwork so OSCILL can compare what repeats and what changes across your archive.
                </p>
                <Button variant="outline" arrow onClick={() => onNavigate('add-artwork')}>
                  Add another artwork
                </Button>
              </>
            ) : (
              <>
                <h2>
                  {leadInsight || (newTraits.length
                    ? `${newTraits[0]} entered your recent reflections.`
                    : 'Your recent works are reinforcing your current language.')}
                </h2>
                {newTraits.length > 0 && (
                  <p className="id-shift-meta">
                    Newly surfaced: {newTraits.join(' · ')}
                  </p>
                )}
                {droppedTraits.length > 0 && (
                  <p className="id-quiet">
                    Quieter lately: {droppedTraits.slice(0, 3).join(' · ')}
                  </p>
                )}
                <div className="id-head-actions">
                  <Button variant="text" onClick={() => onNavigate('identity-history')}>
                    Explore full history →
                  </Button>
                  <Button variant="text" onClick={() => onNavigate('archives-compare')}>
                    Compare saved versions →
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Section 5: Works Behind the Observations ───────────── */}
      {contributingArtworks.length > 0 && (
        <section className="pg id-section id-works">
          <div className="id-works-head">
            <div>
              <p className="pg-kicker">Artwork contributing to the identity</p>
              <h2>Works behind the observations.</h2>
            </div>
            <Button variant="text" onClick={() => onNavigate('my-artwork')}>
              View all artworks →
            </Button>
          </div>

          <ul className="id-works-grid">
            {contributingArtworks.map(({ art, traits }) => (
              <li key={art.id} className="id-work-card">
                <button
                  type="button"
                  className="id-work-img"
                  onClick={() => onNavigate('artwork', art.id)}
                  aria-label={`Open ${art.title || 'artwork'}`}
                >
                  <ArtworkImage artwork={art} />
                </button>
                <div className="id-work-body">
                  <h3>{art.title || 'Untitled'}</h3>
                  <p className="id-work-date">Added {date(art.created_at)}</p>
                  {traits.length > 0 && (
                    <p className="id-work-traits">{traits.slice(0, 3).join(' · ')}</p>
                  )}
                  <Button variant="text" onClick={() => onNavigate('artwork', art.id)}>
                    View artwork →
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Section 6: Bottom History CTA ──────────────────────── */}
      <section className="pg id-section id-history-cta">
        <p className="pg-kicker">Identity, in progress</p>
        <h2>See how the language has changed over time.</h2>
        <div className="id-head-actions">
          <Button variant="outline" arrow onClick={() => onNavigate('identity-history')}>
            View Identity History
          </Button>
          <Button variant="text" onClick={() => onNavigate('archives-timeline')}>
            Snapshots &amp; notes in Timeline →
          </Button>
        </div>
      </section>

      {savedAt && (
        <Snackbar
          message="Snapshot saved to Timeline"
          timestamp={savedAt}
          actionLabel="View"
          onAction={() => onNavigate('archives-timeline')}
          onClose={() => setSavedAt(null)}
        />
      )}
    </div>
  );
};

export default IdentityPage;

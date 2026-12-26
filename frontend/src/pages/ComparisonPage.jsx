import { useState, useEffect } from 'react';
import { identity, comparison } from '../api.js';
import { Button } from '../components/ui/index.js';
import { formatDate } from '../utils/dateUtils.js';

const SimilarityRing = ({ score }) => {
  const pct = Math.round(score * 100);
  const r = 36;
  const cx = 44;
  const cy = 44;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--sp-2)' }}>
      <svg width={88} height={88} aria-hidden="true">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--border-subtle)" strokeWidth={5} />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={5}
          strokeDasharray={`${dash} ${circ}`}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          style={{ fontSize: 18, fill: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}
        >
          {pct}%
        </text>
      </svg>
      <span className="pg-kicker">Similarity</span>
    </div>
  );
};

const TraitColumn = ({ title, traits, prefix = '', accent = false }) => (
  <div>
    <p className="pg-kicker">{title} ({traits.length})</p>
    {traits.length === 0 ? (
      <p className="art-small">—</p>
    ) : (
      <div className="prof-tag-list">
        {traits.map((t, i) => (
          <span key={i} className={`prof-tag${accent ? ' prof-tag--accent' : ''}`}>
            {prefix}{t}
          </span>
        ))}
      </div>
    )}
  </div>
);

export default function ComparisonPage({ artworks = [], currentUser, onNavigate }) {
  const tz = currentUser?.timezone || 'UTC';
  const lang = currentUser?.language || 'en';
  const fmtDate = (val) => formatDate(val, tz, lang);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [versions, setVersions] = useState([]);
  const [versionA, setVersionA] = useState('');
  const [versionB, setVersionB] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchingVersions, setFetchingVersions] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    identity.getProfileData()
      .then((data) => setTemplates(data.identities || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedTemplate) return;
    setFetchingVersions(true);
    setVersions([]);
    setVersionA('');
    setVersionB('');
    setResult(null);
    comparison.listVersions(selectedTemplate)
      .then((data) => setVersions(data.versions || []))
      .catch(() => setVersions([]))
      .finally(() => setFetchingVersions(false));
  }, [selectedTemplate]);

  const handleCompare = async () => {
    if (!versionA || !versionB) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await comparison.compareVersions(versionA, versionB);
      if (data.error) throw new Error(data.error);
      setResult(data);
    } catch (e) {
      setError(e.message || 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Your archive · Compare</p>
        <h1 className="pg-title">Compare versions</h1>
        <p className="pg-lead">Place two saved snapshots side by side to see what shifted.</p>
      </header>

      <div className="prof-panel">
        {templates.length === 0 ? (
          <p className="art-quiet">No identity profiles yet. Upload artwork and generate a reflection first.</p>
        ) : (
          <>
            <div className="os-field">
              <label className="os-field-title" htmlFor="cmp-template">Select artwork</label>
              <select
                id="cmp-template"
                className="os-input"
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value)}
              >
                <option value="">— Choose an artwork —</option>
                {templates.map((t, idx) => {
                  const artTitle = artworks.find((a) => a.id === t.artwork_id)?.title || t.title;
                  const ver = t.version != null ? `v${t.version}` : `#${idx + 1}`;
                  const datePart = t.created_at ? ` — ${fmtDate(t.created_at)}` : '';
                  return (
                    <option key={t.id} value={t.id}>
                      {artTitle ? `${artTitle} · ` : ''}Identity {ver}{datePart}
                    </option>
                  );
                })}
              </select>
            </div>

            {fetchingVersions && <p className="art-small">Loading saved versions…</p>}

            {versions.length > 0 && (
              <div className="prof-compare-grid">
                <div className="os-field">
                  <label className="os-field-title" htmlFor="cmp-va">Version A</label>
                  <select id="cmp-va" className="os-input" value={versionA} onChange={(e) => setVersionA(e.target.value)}>
                    <option value="">— Pick version —</option>
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Version {v.version_number} — {fmtDate(v.created_at)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="os-field">
                  <label className="os-field-title" htmlFor="cmp-vb">Version B</label>
                  <select id="cmp-vb" className="os-input" value={versionB} onChange={(e) => setVersionB(e.target.value)}>
                    <option value="">— Pick version —</option>
                    {versions.filter((v) => v.id !== versionA).map((v) => (
                      <option key={v.id} value={v.id}>
                        Version {v.version_number} — {fmtDate(v.created_at)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {selectedTemplate && !fetchingVersions && versions.length < 2 && (
              <div style={{ marginTop: 'var(--sp-4)' }}>
                <p className="art-small">
                  {versions.length === 1
                    ? 'Only 1 saved version exists. Save at least 2 versions to compare.'
                    : 'No saved versions for this artwork yet.'}
                </p>
                {onNavigate && (
                  <Button variant="text" onClick={() => onNavigate('archives-timeline')}>
                    Save a version on Timeline →
                  </Button>
                )}
              </div>
            )}

            <div style={{ marginTop: 'var(--sp-5)' }}>
              <Button onClick={handleCompare} disabled={!versionA || !versionB || loading}>
                {loading ? 'Comparing…' : 'Compare versions'}
              </Button>
            </div>
          </>
        )}
      </div>

      {error && <p className="pg-error" role="alert">{error}</p>}

      {result && (
        <>
          <div className="prof-panel prof-compare-summary">
            <div style={{ flex: 1, minWidth: 'min(100%, 14rem)' }}>
              <p className="pg-kicker">Summary</p>
              <p style={{ marginTop: 'var(--sp-2)', color: 'var(--text-primary)' }}>{result.summary}</p>
              <div className="prof-stats">
                <div className="prof-stat">
                  <p className="prof-stat-val">{result.shared_traits?.length ?? 0}</p>
                  <p className="prof-stat-label">Shared</p>
                </div>
                <div className="prof-stat">
                  <p className="prof-stat-val">+{result.added_traits?.length ?? 0}</p>
                  <p className="prof-stat-label">Added</p>
                </div>
                <div className="prof-stat">
                  <p className="prof-stat-val">−{result.removed_traits?.length ?? 0}</p>
                  <p className="prof-stat-label">Removed</p>
                </div>
              </div>
            </div>
            <SimilarityRing score={result.similarity_score ?? 0} />
          </div>

          {(result.version_a?.core_identity || result.version_b?.core_identity) && (
            <div className="prof-compare-grid">
              {[result.version_a, result.version_b].map((v, i) => v?.core_identity && (
                <div key={i} className="prof-panel" style={{ marginTop: 0 }}>
                  <p className="pg-kicker">Version {v.version_number} — Core</p>
                  <p style={{ marginTop: 'var(--sp-2)', color: 'var(--text-primary)' }}>“{v.core_identity}”</p>
                </div>
              ))}
            </div>
          )}

          <div className="prof-panel">
            <p className="pg-kicker">Trait breakdown</p>
            <div className="prof-diff-cols">
              <TraitColumn title="Shared" traits={result.shared_traits || []} />
              <TraitColumn title="Added in B" traits={result.added_traits || []} prefix="+ " accent />
              <TraitColumn title="Removed in B" traits={result.removed_traits || []} prefix="− " />
            </div>
          </div>

          {result.value_changes?.length > 0 && (
            <div className="prof-panel">
              <p className="pg-kicker" style={{ marginBottom: 'var(--sp-3)' }}>Intensity changes</p>
              <ul className="trait-list">
                {result.value_changes.map((c, i) => (
                  <li key={i} className="trait-row">
                    <span className="trait-name">{c.trait}</span>
                    <span className="trait-state">{c.from} → {c.to}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

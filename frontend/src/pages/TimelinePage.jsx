import { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { identity, timeline, identityNotes } from '../api.js';
import Snackbar from '../components/identity/Snackbar.jsx';
import { Button, ChipGroup } from '../components/ui/index.js';
import { formatDate } from '../utils/dateUtils.js';
import { useThemeMode, readSegmentPalette, readToken } from '../utils/useThemeMode.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const NOTE_MAX = 280;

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

const IntensityChart = ({ intensitySeries, analysisEvents, timezone = 'UTC', language = 'en' }) => {
  const [selectedIndex, setSelectedIndex] = useState(null);
  const mode = useThemeMode();
  const palette = readSegmentPalette();
  const textMuted = readToken('--text-muted');
  const gridColor = readToken('--border-subtle');
  const { versions = [], series = [] } = intensitySeries || {};

  if (!series.length) {
    return (
      <p className="art-quiet">
        Add more artworks with confirmed trait intensities to see how they have shifted over time.
      </p>
    );
  }

  const data = {
    labels: versions.map((v) => `v${v}`),
    datasets: series.map((s, i) => ({
      label: s.trait,
      data: s.values,
      borderColor: palette[i % palette.length],
      backgroundColor: palette[i % palette.length],
      spanGaps: true,
      tension: 0.25,
      pointRadius: 4,
      pointHoverRadius: 6,
    })),
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    onClick: (_evt, elements) => {
      if (elements?.length) setSelectedIndex(elements[0].index);
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          afterBody: (items) => {
            const idx = items[0]?.dataIndex;
            return analysisEvents[idx] ? ['', 'Click point to see traits'] : [];
          },
        },
      },
    },
    scales: {
      y: {
        title: { display: true, text: 'Intensity (0–10)', color: textMuted },
        ticks: { color: textMuted },
        grid: { color: gridColor },
        min: 0,
        suggestedMax: 10,
      },
      x: {
        title: { display: true, text: 'Identity version', color: textMuted },
        ticks: { color: textMuted },
        grid: { color: gridColor },
      },
    },
  };

  const selectedEvent = selectedIndex != null ? analysisEvents[selectedIndex] : null;

  return (
    <div>
      <div className="prof-tag-list" style={{ marginTop: 0, marginBottom: 'var(--sp-3)' }}>
        {series.map((s, i) => (
          <span key={s.trait} className="prof-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, background: palette[i % palette.length], display: 'inline-block' }} />
            {s.trait}
          </span>
        ))}
      </div>

      <div style={{ position: 'relative', height: '16rem' }}>
        <Line
          key={mode}
          data={data}
          options={options}
          role="img"
          aria-label={`Line chart of trait intensity across ${versions.length} identity versions`}
        />
      </div>

      {selectedEvent && (
        <div className="prof-callout">
          <p className="pg-kicker">
            v{versions[selectedIndex]} · {selectedEvent.date ? formatDate(selectedEvent.date, timezone, language) : ''}
          </p>
          {selectedEvent.traits_snapshot?.length > 0 ? (
            <div className="prof-tag-list">
              {selectedEvent.traits_snapshot.map((t, i) => <span key={i} className="prof-tag prof-tag--accent">{t}</span>)}
            </div>
          ) : (
            <p className="art-small">No confirmed traits recorded for this version.</p>
          )}
        </div>
      )}
    </div>
  );
};

const VersionNotes = ({ versionId }) => {
  const [notes, setNotes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [noteError, setNoteError] = useState('');

  useEffect(() => {
    identityNotes.getForVersion(versionId)
      .then((data) => setNotes(data.notes || []))
      .catch((err) => setNoteError(err?.message || 'Could not load notes.'))
      .finally(() => setLoaded(true));
  }, [versionId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || text.length > NOTE_MAX || saving) return;
    setSaving(true);
    setNoteError('');
    try {
      const res = await identityNotes.add(versionId, text);
      if (res?.note) {
        setNotes((prev) => [...prev, res.note]);
        setDraft('');
      }
    } catch (err) {
      setNoteError(err?.message || 'Could not save note. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId) => {
    if (deletingId) return;
    setDeletingId(noteId);
    setNoteError('');
    try {
      await identityNotes.remove(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err) {
      setNoteError(err?.message || 'Could not delete note. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  if (!loaded) return null;

  return (
    <div className="prof-notes">
      {notes.map((note) => (
        <div key={note.id} className="prof-note-row">
          <span>“{note.note_text}”</span>
          <Button
            variant="text"
            onClick={() => handleDelete(note.id)}
            disabled={deletingId === note.id}
            aria-label="Delete note"
          >
            {deletingId === note.id ? 'Removing…' : 'Remove'}
          </Button>
        </div>
      ))}

      {noteError && <p className="pg-error" role="alert">{noteError}</p>}

      <form className="prof-note-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="os-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, NOTE_MAX))}
          placeholder="Add a personal note about this moment…"
          aria-label="Add a personal note"
          maxLength={NOTE_MAX}
          disabled={saving}
        />
        <Button type="submit" size="sm" variant="outline" disabled={!draft.trim() || saving}>
          Add note
        </Button>
      </form>
    </div>
  );
};

const EventCard = ({ event, timezone = 'UTC', language = 'en' }) => {
  const isSaved = event.event_type === 'saved_version';
  return (
    <article className={`prof-event${isSaved ? ' prof-event--saved' : ''}`}>
      <div className="prof-event-head">
        <div>
          <p className="pg-kicker">{isSaved ? 'Saved snapshot' : 'Artwork analysis'}</p>
          <h3 className="prof-event-title">{event.title}</h3>
        </div>
        {event.date && (
          <span className="prof-event-date">
            {formatDate(event.date, timezone, language)}
          </span>
        )}
      </div>

      {event.summary && <p style={{ marginTop: 'var(--sp-2)' }}>{event.summary}</p>}

      {event.traits_snapshot?.length > 0 && (
        <div className="prof-tag-list">
          {event.traits_snapshot.map((t, i) => <span key={i} className="prof-tag prof-tag--accent">{t}</span>)}
        </div>
      )}

      {event.change_score > 0 && (
        <p className="art-small">Change score: {Math.round(event.change_score * 100)}%</p>
      )}

      {isSaved && event.id && <VersionNotes versionId={event.id} />}
    </article>
  );
};

const formatTemplateLabel = (t, idx, artworks = []) => {
  const artTitle = artworks.find((a) => a.id === t.artwork_id)?.title || t.title;
  const ver = t.version != null ? `v${t.version}` : `#${idx + 1}`;
  return artTitle ? `${artTitle} · ${ver}` : `Identity ${ver}`;
};

export default function TimelinePage({ artworks = [], currentUser, onNavigate }) {
  const tz = currentUser?.timezone || 'UTC';
  const lang = currentUser?.language || 'en';
  const [events, setEvents] = useState([]);
  const [summary, setSummary] = useState(null);
  const [changes, setChanges] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('timeline');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState('');

  const loadAll = async () => {
    try {
      const [tl, ch, pd] = await Promise.all([
        timeline.get(),
        timeline.getChanges(),
        identity.getProfileData().catch(() => ({ identities: [] })),
      ]);
      setEvents(tl?.events || []);
      setSummary(tl?.summary || {});
      setChanges(ch);
      const ids = pd?.identities || [];
      setTemplates(ids);
      if (ids.length && !selectedTemplateId) setSelectedTemplateId(ids[0].id);
    } catch {
      setError('Could not load timeline.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveVersion = async () => {
    const tid = selectedTemplateId || templates[0]?.id;
    if (!tid || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await identity.saveVersion(tid);
      setNotice('Identity version saved.');
      setSavedAt(res?.version?.created_at || new Date().toISOString());
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not save version.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportSummary = async () => {
    if (exporting) return;
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const result = await identity.exportSummary();
      const dateStamp = (result.exported_at || new Date().toISOString()).slice(0, 10);
      downloadJson(result, `identity-summary-${dateStamp}.json`);
      setNotice('Identity summary exported.');
    } catch (err) {
      setError(err.message || 'Could not export summary.');
    } finally {
      setExporting(false);
    }
  };

  const analysisEvents = events.filter((e) => e.event_type === 'artwork_analysis');

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Your archive · Timeline</p>
        <h1 className="pg-title">Timeline</h1>
        <p className="pg-lead">Saved identity snapshots, personal notes, and how confirmed traits evolve.</p>
      </header>

      <div className="prof-toolbar">
        <div className="prof-toolbar-group">
          {templates.length > 1 && (
            <select
              className="os-input prof-select"
              aria-label="Artwork template to snapshot"
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
            >
              {templates.map((t, idx) => (
                <option key={t.id} value={t.id}>
                  {formatTemplateLabel(t, idx, artworks)}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" onClick={handleSaveVersion} disabled={saving || !templates.length}>
            {saving ? 'Saving…' : 'Save version'}
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportSummary} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export summary'}
          </Button>
        </div>

        {onNavigate && (
          <Button variant="text" onClick={() => onNavigate('archives-compare')}>
            Compare saved versions →
          </Button>
        )}
      </div>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <div style={{ marginTop: 'var(--sp-5)' }}>
        <ChipGroup
          ariaLabel="Timeline view"
          options={[
            { value: 'timeline', label: 'Timeline' },
            { value: 'changes', label: 'Trait changes' },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />
      </div>

      {loading ? (
        <p className="art-quiet" style={{ marginTop: 'var(--sp-6)' }}>Loading timeline…</p>
      ) : events.length === 0 ? (
        <div className="prof-empty">
          <h2>No timeline yet</h2>
          <p>Upload artwork and generate reflections to build your identity timeline.</p>
          {onNavigate && <Button onClick={() => onNavigate('add-artwork')}>Add artwork</Button>}
        </div>
      ) : activeTab === 'timeline' ? (
        <>
          {summary && (
            <div className="prof-stats">
              <div className="prof-stat">
                <p className="prof-stat-val">{summary.total_events ?? 0}</p>
                <p className="prof-stat-label">Total events</p>
              </div>
              <div className="prof-stat">
                <p className="prof-stat-val">{summary.identity_shifts ?? 0}</p>
                <p className="prof-stat-label">Identity shifts</p>
              </div>
              {summary.most_stable_trait && (
                <div className="prof-stat">
                  <p className="prof-stat-val">{summary.most_stable_trait}</p>
                  <p className="prof-stat-label">Most stable trait</p>
                </div>
              )}
            </div>
          )}

          {changes && (
            <div className="prof-panel">
              <p className="pg-kicker" style={{ marginBottom: 'var(--sp-3)' }}>Trait intensity over time</p>
              <IntensityChart intensitySeries={changes.intensity_series} analysisEvents={analysisEvents} timezone={tz} language={lang} />
            </div>
          )}

          <div className="prof-events">
            {events.map((event, i) => <EventCard key={event.id || i} event={event} timezone={tz} language={lang} />)}
          </div>
        </>
      ) : changes ? (
        <>
          <div className="prof-panel">
            <p className="pg-kicker">Identity volatility</p>
            <p className="prof-stat-val" style={{ marginTop: 'var(--sp-2)' }}>
              {Math.round((changes.volatility_score || 0) * 100)}%
            </p>
            {changes.summary && <p style={{ marginTop: 'var(--sp-2)' }}>{changes.summary}</p>}
          </div>

          {[
            { key: 'stable_traits', label: 'Stable traits' },
            { key: 'emerging_traits', label: 'Emerging traits', accent: true },
            { key: 'fading_traits', label: 'Fading traits' },
          ].map(({ key, label, accent }) => changes[key]?.length > 0 && (
            <div key={key} className="prof-panel">
              <p className="pg-kicker">{label}</p>
              <div className="prof-tag-list">
                {changes[key].map((t, i) => (
                  <span key={i} className={`prof-tag${accent ? ' prof-tag--accent' : ''}`}>{t}</span>
                ))}
              </div>
            </div>
          ))}

          {changes.intensity_trends?.length > 0 && (
            <div className="prof-panel">
              <p className="pg-kicker" style={{ marginBottom: 'var(--sp-3)' }}>Intensity trends</p>
              <ul className="trait-list">
                {changes.intensity_trends.map((t, i) => (
                  <li key={i} className="trait-row">
                    <span className="trait-name">{t.trait}</span>
                    <span className="trait-state">
                      {t.direction === 'increasing' ? '↑' : '↓'} {Math.abs(t.delta).toFixed(2)} · avg {t.avg}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <div className="prof-empty">
          <p>Upload more artworks to see trait changes over time.</p>
        </div>
      )}

      {savedAt && (
        <Snackbar
          message="Identity version saved"
          timestamp={savedAt}
          onClose={() => setSavedAt(null)}
        />
      )}
    </div>
  );
}

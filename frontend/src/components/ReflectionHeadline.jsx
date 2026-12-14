import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/index.js';

const MIN_HEADLINE_LEN = 2;
const MAX_HEADLINE_LEN = 160;

const BOILERPLATE_OPENING_RE = /^(?:in this (?:piece|work|artwork|image),?\s*|looking at this (?:piece|work|artwork|image),?\s*|this (?:piece|work|artwork|image|reflection)\s+(?:captures|explores|presents|offers|reveals|suggests|holds)\s+|there (?:is|appears to be|seems to be)\s+)/i;

const TRAILING_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'in', 'on', 'at', 'to', 'for',
  'with', 'by', 'from', 'that', 'which', 'as', 'is', 'are', 'was', 'were',
  'be', 'may', 'might',
]);

function stripEdgePunctuation(text) {
  let out = String(text || '').replace(/\s+/g, ' ').trim();
  let prev = null;
  while (out && out !== prev) {
    prev = out;
    out = out.replace(/^["'“”‘’`*_]+|["'“”‘’`*_]+$/g, '').trim();
    out = out.replace(/[.;:,]+$/g, '').trim();
  }
  return out;
}

function deriveFallbackHeadline(content, artworkTitle = '') {
  const raw = String(content || '').trim();
  if (raw) {
    const firstPara = raw.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
    const cleanedPara = firstPara.replace(BOILERPLATE_OPENING_RE, '').trim();
    const firstClause = cleanedPara.split(/[.!?;\n]|\s+[—–]\s+/)[0].trim();
    const words = firstClause
      .split(/\s+/)
      .map((w) => w.replace(/^["'“”‘’`*_(),;:.]+|["'“”‘’`*_(),;:.]+$/g, ''))
      .filter(Boolean);

    if (words.length >= 4) {
      const selected = words.slice(0, 8);
      while (selected.length > 4 && TRAILING_STOPWORDS.has(selected[selected.length - 1].toLowerCase())) {
        selected.pop();
      }
      const joined = stripEdgePunctuation(selected.join(' '));
      if (joined) {
        return joined[0].toUpperCase() + joined.slice(1);
      }
    }
  }

  const cleanTitle = stripEdgePunctuation(artworkTitle);
  if (cleanTitle) {
    const shortTitle = cleanTitle.split(/\s+/).slice(0, 4).join(' ');
    return `Quiet observations on ${shortTitle}`;
  }

  return 'Quiet observations on form and presence';
}

const ReflectionHeadline = ({
  reflection,
  artworkTitle = '',
  onSave,
  disabled = false,
  variant = 'detail',
}) => {
  const savedHeadline = (reflection?.headline || reflection?.reflection_headline || '').trim();
  const displayHeadline = savedHeadline || deriveFallbackHeadline(reflection?.content, artworkTitle);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(displayHeadline);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    setEditing(false);
    setDraft(displayHeadline);
    setError('');
  }, [reflection?.id, savedHeadline]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const openEdit = () => {
    if (disabled || saving) return;
    setDraft(displayHeadline);
    setError('');
    setEditing(true);
  };

  const cancel = () => {
    if (saving) return;
    setDraft(displayHeadline);
    setError('');
    setEditing(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving || disabled) return;

    const cleaned = draft.replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      setError('Headline cannot be empty.');
      return;
    }
    if (cleaned.length < MIN_HEADLINE_LEN) {
      setError(`Headline must be at least ${MIN_HEADLINE_LEN} characters.`);
      return;
    }
    if (cleaned.length > MAX_HEADLINE_LEN) {
      setError(`Headline must be ${MAX_HEADLINE_LEN} characters or fewer.`);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave(cleaned);
      setEditing(false);
    } catch (err) {
      setError(err?.message || 'Could not save headline.');
    } finally {
      setSaving(false);
    }
  };

  if (!reflection) return null;

  return (
    <div className={`rf-headline rf-headline--${variant}`}>
      {editing ? (
        <form className="rf-headline-form" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            className="os-input rf-headline-input"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !saving) {
                e.preventDefault();
                cancel();
              }
            }}
            disabled={saving}
            maxLength={180}
            aria-label="Reflection headline"
            aria-invalid={error ? true : undefined}
          />
          <div className="rf-headline-controls">
            <Button type="submit" size="sm" disabled={saving || !draft.trim()}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button type="button" variant="text" size="sm" onClick={cancel} disabled={saving}>
              Cancel
            </Button>
          </div>
          {error && <p className="pg-error rf-headline-error" role="alert">{error}</p>}
        </form>
      ) : (
        <div className="rf-headline-row">
          <h2 className="rf-headline-text">{displayHeadline}</h2>
          <button
            type="button"
            className="rf-headline-edit"
            onClick={openEdit}
            disabled={disabled}
            aria-label="Edit reflection headline"
          >
            Edit
          </button>
        </div>
      )}
    </div>
  );
};

export default ReflectionHeadline;

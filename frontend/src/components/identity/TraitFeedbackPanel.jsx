import { useEffect, useState } from 'react';
import { identity as identityApi } from '../../api.js';
import { Button, TextareaField } from '../ui/index.js';
import { slugifyTrait } from '../../utils/archive.js';

/**
 * Interactive observation feedback + "OSCILL Confirming What Changed" panel.
 * Supports:
 *   - "Yes, this resonates" (resonate)
 *   - "Not quite"           (reject, with optional note)
 *   - "Tell OSCILL more"    (refine, with user nuance / optional rename)
 */
export default function TraitFeedbackPanel({
  trait,
  onUpdated,
  onOpenTraitDetail,
  onContinueIdentity,
  onClose,
  compact = false,
}) {
  const [mode, setMode] = useState('choose'); // 'choose' | 'reject' | 'refine' | 'confirmed'
  const [note, setNote] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [whatChanged, setWhatChanged] = useState(null);

  useEffect(() => {
    setMode('choose');
    setNote('');
    setNewLabel(trait?.label || '');
    setError('');
    setWhatChanged(null);
  }, [trait?.id]);

  if (!trait) return null;

  const submit = async (action, extra = {}) => {
    if (submitting) return;
    if (action === 'refine' && !note.trim() && (!newLabel.trim() || newLabel.trim() === trait.label)) {
      setError('Share a short thought or wording change so OSCILL knows how to adjust this.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        action,
        ...(extra.note !== undefined ? { note: extra.note } : (note.trim() ? { note: note.trim() } : {})),
        ...(action === 'refine' && newLabel.trim() && newLabel.trim() !== trait.label
          ? { new_label: newLabel.trim() }
          : {}),
      };
      const res = await identityApi.submitTraitFeedback(trait.id, payload);
      setWhatChanged(res?.what_changed || null);
      setMode('confirmed');
      onUpdated?.(res);
    } catch (err) {
      setError(err.message || 'Could not save feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const slug = whatChanged?.trait_slug || trait.slug || slugifyTrait(trait.label);

  if (mode === 'confirmed' && whatChanged) {
    return (
      <div className={`os-fb-panel os-fb-panel--confirmed${compact ? ' os-fb-panel--compact' : ''}`} role="status">
        <div className="os-fb-head">
          <p className="pg-kicker">What changed</p>
          {onClose && (
            <button type="button" className="os-fb-close" onClick={onClose} aria-label="Close confirmation">
              ×
            </button>
          )}
        </div>
        <h3 className="os-fb-title">{whatChanged.headline}</h3>
        <p className="os-fb-summary">{whatChanged.summary}</p>

        <div className="os-fb-diff">
          <div className="os-fb-diff-col">
            <span className="os-fb-diff-kicker">Before</span>
            <p className="os-fb-diff-label">{whatChanged.before?.label}</p>
            <span className="trait-state">
              {whatChanged.before?.state || 'Early'} · {whatChanged.before?.is_confirmed ? 'Included' : 'Set aside'}
            </span>
          </div>
          <span className="os-fb-diff-arrow" aria-hidden="true">→</span>
          <div className="os-fb-diff-col os-fb-diff-col--after">
            <span className="os-fb-diff-kicker">After</span>
            <p className="os-fb-diff-label">{whatChanged.after?.label}</p>
            <span className="trait-state">
              {whatChanged.after?.state || 'Early'} · {whatChanged.after?.is_confirmed ? 'Confirmed' : 'Not included'}
            </span>
          </div>
        </div>

        {whatChanged.after?.reason && (
          <p className="os-fb-reason">{whatChanged.after.reason}</p>
        )}

        {whatChanged.changes?.length > 0 && (
          <ul className="os-fb-changes">
            {whatChanged.changes.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}

        <div className="os-fb-actions">
          {onOpenTraitDetail && (
            <Button size="sm" onClick={() => onOpenTraitDetail(slug)}>
              Open trait detail →
            </Button>
          )}
          {onContinueIdentity && (
            <Button variant="outline" size="sm" onClick={onContinueIdentity}>
              Continue to Identity
            </Button>
          )}
          {onClose && (
            <Button variant="text" size="sm" onClick={onClose}>
              Keep reviewing
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`os-fb-panel${compact ? ' os-fb-panel--compact' : ''}`}>
      <div className="os-fb-head">
        <div>
          <p className="pg-kicker">
            Observation · {trait.state || 'Early'}
          </p>
          <h3 className="os-fb-title">{trait.label}</h3>
        </div>
        {onClose && (
          <button type="button" className="os-fb-close" onClick={onClose} aria-label="Close feedback">
            ×
          </button>
        )}
      </div>

      {trait.reason && <p className="os-fb-reason">{trait.reason}</p>}

      {mode === 'choose' && (
        <div className="os-fb-actions">
          <Button size="sm" disabled={submitting} onClick={() => submit('resonate', { note: '' })}>
            {submitting ? 'Saving…' : 'Yes, this resonates'}
          </Button>
          <Button variant="outline" size="sm" disabled={submitting} onClick={() => { setMode('reject'); setError(''); }}>
            Not quite
          </Button>
          <Button variant="outline" size="sm" disabled={submitting} onClick={() => { setMode('refine'); setError(''); }}>
            Tell OSCILL more
          </Button>
          {onOpenTraitDetail && (
            <Button variant="text" size="sm" onClick={() => onOpenTraitDetail(slug)}>
              Trait detail →
            </Button>
          )}
        </div>
      )}

      {mode === 'reject' && (
        <div className="os-fb-form">
          <TextareaField
            title="Optional note — what feels off?"
            rows={2}
            placeholder="e.g. This work felt calmer than melancholic to me…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
          />
          <div className="os-fb-actions">
            <Button size="sm" disabled={submitting} onClick={() => submit('reject')}>
              {submitting ? 'Updating…' : 'Set aside this trait'}
            </Button>
            <Button variant="text" size="sm" disabled={submitting} onClick={() => { setMode('choose'); setError(''); }}>
              Back
            </Button>
          </div>
        </div>
      )}

      {mode === 'refine' && (
        <div className="os-fb-form">
          <label className="os-field">
            <span className="os-field-label">Trait wording (optional)</span>
            <input
              type="text"
              className="os-input"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={trait.label}
              disabled={submitting}
            />
          </label>
          <TextareaField
            title="Tell OSCILL more"
            rows={3}
            placeholder="Share what this trait actually means to you or why it showed up here…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
          />
          <div className="os-fb-actions">
            <Button size="sm" disabled={submitting} onClick={() => submit('refine')}>
              {submitting ? 'Updating…' : 'Update reading'}
            </Button>
            <Button variant="text" size="sm" disabled={submitting} onClick={() => { setMode('choose'); setError(''); }}>
              Back
            </Button>
          </div>
        </div>
      )}

      {error && <p className="pg-error" role="alert">{error}</p>}
    </div>
  );
}

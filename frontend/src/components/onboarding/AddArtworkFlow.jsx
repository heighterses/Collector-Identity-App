import { useEffect, useRef, useState } from 'react';
import { artwork as artworkApi } from '../../api.js';
import OnboardingShell from './OnboardingShell.jsx';
import GuidedConversationStep from './GuidedConversationStep.jsx';
import ProcessingStep from './ProcessingStep.jsx';
import { Button, Chip, Field, TextareaField } from '../ui/index.js';

const MAX_BYTES = 10 * 1024 * 1024;
const RELATIONSHIPS = [
  { value: 'created', label: 'Created' },
  { value: 'collected', label: 'Collected' },
  { value: 'discovered', label: 'Discovered' },
];

const UploadIcon = () => (
  <svg className="ob-drop-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M12 15V3M7 8l5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
  </svg>
);

/**
 * Choose an artwork → details → processing ("Step X of 3").
 * Used by onboarding and by the Add artwork route.
 *
 * onBackFromStart  leaves the flow from step 1
 * onCreated        the artwork exists; refresh the artwork list
 * onDone           processing finished or the user moved on
 * resumeId         reopen the processing step for this artwork
 */
const AddArtworkFlow = ({
  artworks, first = false, resumeId = null, menuItems = [],
  onBackFromStart, onCreated, onRefresh, onDone,
}) => {
  const [step, setStep] = useState(resumeId ? 'conversation' : 'choose');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [year, setYear] = useState('');
  const [whereEncountered, setWhereEncountered] = useState('');
  const [relationship, setRelationship] = useState('');
  const [note, setNote] = useState('');
  const [createdId, setCreatedId] = useState(resumeId);
  const [transcript, setTranscript] = useState(null);
  const [triggerGenerate, setTriggerGenerate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (picked) => {
    if (!picked) return;
    if (!picked.type.startsWith('image/')) { setError('Please select an image file (JPG or PNG)'); return; }
    if (picked.size > MAX_BYTES) { setError('Image must be smaller than 10MB'); return; }
    setError('');
    setFile(picked);
    setStep('details');
  };

  const replace = () => { setError(''); setStep('choose'); };
  const openPicker = () => inputRef.current?.click();

  const onDrag = (e) => {
    e.preventDefault();
    setDragging(e.type === 'dragenter' || e.type === 'dragover');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!navigator.onLine) { setError('You appear to be offline.'); return; }
    if (!file) { setError('Please upload an image file (JPG or PNG)'); setStep('choose'); return; }

    setSaving(true);
    setError('');
    try {
      const data = new FormData();
      data.append('title', title.trim() || 'Untitled'); // the API requires a title
      data.append('artwork_type', 'image');
      data.append('defer_reflection', 'true');
      data.append('imageFile', file);
      if (artist.trim()) data.append('artist', artist.trim());
      if (year.trim()) data.append('year', year.trim());
      if (whereEncountered.trim()) data.append('where_encountered', whereEncountered.trim());
      if (relationship) data.append('relationship', relationship);
      if (note.trim()) data.append('description', note.trim());
      const result = await artworkApi.createWithFile(data);
      setCreatedId(result.artwork.id);
      setStep('conversation');
      await onCreated(result.artwork);
    } catch (err) {
      setError(err.message || 'Failed to create artwork. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (step === 'conversation') {
    return (
      <GuidedConversationStep
        artwork={artworks.find((a) => a.id === createdId) || null}
        artworkId={createdId}
        localImage={preview}
        menuItems={menuItems}
        onContinue={(convoTranscript) => {
          setTranscript(convoTranscript);
          setTriggerGenerate(true);
          setStep('processing');
        }}
      />
    );
  }

  if (step === 'processing') {
    return (
      <ProcessingStep
        artwork={artworks.find((a) => a.id === createdId) || null}
        artworkId={createdId}
        localImage={preview}
        menuItems={menuItems}
        onRefresh={onRefresh}
        onDone={onDone}
        step={4}
        total={4}
        triggerGenerate={triggerGenerate}
        conversationTranscript={transcript}
      />
    );
  }

  if (step === 'details' && file) {
    return (
      <OnboardingShell step={2} total={4} onBack={replace} menuItems={menuItems} className="ob-media">
        <div className="ob-frame">
          {preview && <img src={preview} alt="Your chosen artwork" />}
        </div>
        <form className="ob-form" onSubmit={submit}>
          <h1 className="ob-form-title">Artwork details</h1>
          <div className="ob-form-row">
            <Field title="Artwork title" optional placeholder="Untitled" maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
            <Field title="Artist" optional placeholder="Unknown artist" maxLength={255} value={artist} onChange={(e) => setArtist(e.target.value)} />
          </div>
          <div className="ob-form-row ob-form-row--year">
            <Field title="Year" optional placeholder="Year, if known" maxLength={50} value={year} onChange={(e) => setYear(e.target.value)} />
            <Field title="Where encountered" optional placeholder="Gallery, studio, book, online…" maxLength={255} value={whereEncountered} onChange={(e) => setWhereEncountered(e.target.value)} />
          </div>
          <div className="os-field">
            <span className="os-field-title" id="ob-rel-title">Relationship to artwork · Optional</span>
            <div className="os-chip-group ob-rel-group" role="group" aria-labelledby="ob-rel-title">
              {RELATIONSHIPS.map((r) => (
                <Chip
                  key={r.value}
                  selected={relationship === r.value}
                  onClick={() => setRelationship((prev) => (prev === r.value ? '' : r.value))}
                >
                  {r.label}
                </Chip>
              ))}
            </div>
          </div>
          <div className="ob-note-block">
            <h2 id="ob-note-title">What made you save this?</h2>
            <p>Optional · A sentence is enough—or leave this for later.</p>
            <TextareaField
              aria-labelledby="ob-note-title"
              rows={4}
              placeholder="There was something in the scale and stillness that made me pause…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {error && <p className="ob-error" role="alert">{error}</p>}
          <div className="ob-form-actions">
            <Button variant="outline" className="ob-replace" onClick={replace}>
              <span aria-hidden="true">← </span>Replace artwork
            </Button>
            <Button type="submit" disabled={saving || !file}>
              {saving ? 'Adding…' : (
                <>
                  <span className="only-wide">Begin guided conversation</span>
                  <span className="only-phone">Continue</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell
      step={1}
      total={4}
      onBack={onBackFromStart}
      menuItems={menuItems}
      className="ob-split ob-split--upload"
      actions={(
        <div className="ob-phone ob-stack">
          <Button variant="outline" onClick={onBackFromStart}>Back</Button>
          <Button onClick={openPicker}>Choose from device</Button>
        </div>
      )}
    >
      <div className="ob-intro">
        <p className="ob-kicker">{first ? 'Your first artwork' : 'New artwork'}</p>
        <h1 className="ob-title">Choose an <br className="only-phone" />artwork.</h1>
        <p className="ob-lead">
          Something you created, collected, encountered, saved, or simply cannot stop thinking about.
        </p>
      </div>
      <button
        type="button"
        className={`ob-drop${dragging ? ' ob-drop--active' : ''}`}
        onClick={openPicker}
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={onDrag}
        onDrop={(e) => { onDrag(e); choose(e.dataTransfer.files?.[0]); }}
      >
        <UploadIcon />
        <span className="ob-drop-text">Drop an image here, or choose one from your device.</span>
        <span className="ob-drop-kind">Image file</span>
      </button>
      <input
        ref={inputRef}
        id="ob-file"
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }}
      />
      <div className="ob-next">
        <p className="ob-note">An image is required to continue. JPG or PNG, up to 10MB.</p>
        {error && <p className="ob-error" role="alert">{error}</p>}
        <div className="ob-desktop">
          <Button variant="outline" onClick={onBackFromStart}>Back</Button>
        </div>
      </div>
    </OnboardingShell>
  );
};

export default AddArtworkFlow;

import { useState, useEffect, useRef } from 'react';
import { artwork } from '../api.js';
import { Button, Chip, Field, TextareaField } from '../components/ui/index.js';

const RELATIONSHIPS = [
  { value: 'created', label: 'Created' },
  { value: 'collected', label: 'Collected' },
  { value: 'discovered', label: 'Discovered' },
];

const INITIAL_FORM = {
  title: '',
  artist: '',
  year: '',
  where_encountered: '',
  relationship: '',
  description: '',
  imageFile: null,
};

/**
 * Inline artwork upload card rendered inside ChatPage's upload step.
 * Built with OSCILL shared controls (no legacy classes).
 */
const AddArtworkPage = ({ onArtworkCreated }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [checkingExisting, setCheckingExisting] = useState(true);
  const [artworks, setArtworks] = useState([]);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [imagePreview, setImagePreview] = useState(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCheckingExisting(true);
    artwork.getMine()
      .then((d) => { if (!cancelled) setArtworks(d?.artworks || []); })
      .catch(() => { if (!cancelled) setArtworks([]); })
      .finally(() => { if (!cancelled) setCheckingExisting(false); });
    return () => { cancelled = true; };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isOnline) { setError('You appear to be offline.'); return; }
    setLoading(true);
    setError('');

    if (!formData.imageFile) {
      setError('Please upload an image file (JPG or PNG).');
      setLoading(false);
      return;
    }
    if (!formData.title.trim()) {
      setError('Title is required.');
      setLoading(false);
      return;
    }

    try {
      const uploadData = new FormData();
      uploadData.append('title', formData.title.trim());
      uploadData.append('artwork_type', 'image');
      uploadData.append('imageFile', formData.imageFile);
      if (formData.artist.trim()) uploadData.append('artist', formData.artist.trim());
      if (formData.year.trim()) uploadData.append('year', formData.year.trim());
      if (formData.where_encountered.trim()) uploadData.append('where_encountered', formData.where_encountered.trim());
      if (formData.relationship) uploadData.append('relationship', formData.relationship);
      if (formData.description.trim()) uploadData.append('description', formData.description.trim());

      const result = await artwork.createWithFile(uploadData);
      setFormData(INITIAL_FORM);
      setImagePreview(null);
      onArtworkCreated(result.artwork);
    } catch (err) {
      setError(err.message || 'Failed to add artwork. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleFileChange = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (JPG or PNG).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image must be smaller than 10MB.');
      return;
    }
    setFormData((prev) => ({ ...prev, imageFile: file }));
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target.result);
    reader.readAsDataURL(file);
    setError('');
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) handleFileChange(e.dataTransfer.files[0]);
  };

  const clearFile = () => {
    setFormData((prev) => ({ ...prev, imageFile: null }));
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const hasImage = Boolean(formData.imageFile);
  const isFormValid = Boolean(formData.title.trim() && hasImage);
  const pieceNumber = artworks.length + 1;

  if (checkingExisting) {
    return (
      <div className="chat-up-loading">
        <p className="pg-kicker">Preparing upload…</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="chat-up">
      <div className="chat-up-head">
        <p className="pg-kicker">Add artwork · Piece #{pieceNumber}</p>
        <p className="chat-up-count">
          {artworks.length} {artworks.length === 1 ? 'work' : 'works'} in archive
        </p>
      </div>

      <div className="chat-up-grid">
        <div className="chat-up-media">
          {!imagePreview ? (
            <button
              type="button"
              className={`chat-up-drop${dragActive ? ' chat-up-drop--active' : ''}`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload artwork image"
            >
              <span className="chat-up-plus" aria-hidden="true">+</span>
              <span className="chat-up-drop-title">Drop an artwork image</span>
              <span className="chat-up-drop-sub">JPG or PNG, up to 10MB</span>
            </button>
          ) : (
            <div className="chat-up-preview">
              <img src={imagePreview} alt="Artwork preview" />
              <Button variant="outline" size="sm" onClick={clearFile}>Remove image</Button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
        </div>

        <div className="chat-up-fields">
          <Field
            title="Title"
            name="title"
            value={formData.title}
            onChange={handleChange}
            placeholder="Untitled work"
            maxLength={255}
            required
          />
          <div className="chat-up-row">
            <Field
              title="Artist"
              optional
              name="artist"
              value={formData.artist}
              onChange={handleChange}
              placeholder="Unknown artist"
              maxLength={255}
            />
            <Field
              title="Year"
              optional
              name="year"
              value={formData.year}
              onChange={handleChange}
              placeholder="Year, if known"
              maxLength={50}
            />
          </div>
          <Field
            title="Where encountered"
            optional
            name="where_encountered"
            value={formData.where_encountered}
            onChange={handleChange}
            placeholder="Gallery, studio, book, online…"
            maxLength={255}
          />
          <div className="os-field">
            <span className="os-field-title" id="chat-up-rel-title">Relationship to artwork · Optional</span>
            <div className="os-chip-group" role="group" aria-labelledby="chat-up-rel-title">
              {RELATIONSHIPS.map((r) => (
                <Chip
                  key={r.value}
                  selected={formData.relationship === r.value}
                  onClick={() => setFormData((prev) => ({
                    ...prev,
                    relationship: prev.relationship === r.value ? '' : r.value,
                  }))}
                >
                  {r.label}
                </Chip>
              ))}
            </div>
          </div>
          <TextareaField
            title="Note"
            optional
            name="description"
            value={formData.description}
            onChange={handleChange}
            placeholder="What drew you to this piece? Note the medium, the moment, or the feeling."
            rows={3}
          />
          {error && <p className="pg-error" role="alert">{error}</p>}
          <div className="chat-up-actions">
            <Button type="submit" size="sm" disabled={loading || !isFormValid}>
              {loading ? 'Adding…' : 'Add to archive'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
};

export default AddArtworkPage;

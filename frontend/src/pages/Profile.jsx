import { useEffect, useRef, useState } from 'react';
import { auth, identity } from '../api.js';
import { Button, ChipGroup, SelectRow } from '../components/ui/index.js';
import { artworkKey } from '../utils/archive.js';
import { normaliseImageUrl } from '../utils/imageUrl.js';
import AccountSection from './profile/AccountSection.jsx';
import PreferencesSection from './profile/PreferencesSection.jsx';
import PrivacySection from './profile/PrivacySection.jsx';
import AiDataSection from './profile/AiDataSection.jsx';
import CollectionsSection from './profile/CollectionsSection.jsx';
import TimelinePage from './TimelinePage.jsx';
import ComparisonPage from './ComparisonPage.jsx';
import Reflections from './Reflections.jsx';

const CORE_NAV = [
  { id: 'profile', label: 'Profile', short: 'Profile' },
  { id: 'profile-account', label: 'Account', short: 'Account' },
  { id: 'profile-preferences', label: 'Preferences', short: 'Prefs' },
  { id: 'profile-privacy', label: 'Privacy', short: 'Privacy' },
  { id: 'profile-ai', label: 'AI / data preferences', short: 'AI / Data' },
];

const ARCHIVE_NAV = [
  { id: 'profile-collections', label: 'Collections', short: 'Collections' },
  { id: 'profile-timeline', label: 'Timeline', short: 'Timeline' },
  { id: 'profile-compare', label: 'Compare', short: 'Compare' },
  { id: 'profile-reflections', label: 'Reflections', short: 'Reflections' },
];

const PERSONAS = [
  {
    id: 'artist',
    title: 'Artist',
    description: 'Shape reflections around making, process, and creative decisions.',
    perspective: 'OSCILL will give more attention to process, intent, and the choices behind making. This is a working perspective—not a permanent label.',
  },
  {
    id: 'collector',
    title: 'Collector',
    description: 'Consider relationships across works, encounters, and an evolving archive.',
    perspective: 'OSCILL will attend to patterns across the works you gather and how your collection shifts over time. This is a working perspective—not a permanent label.',
  },
  {
    id: 'enthusiast',
    title: 'Enthusiast',
    description: 'Keep language open and exploratory across looking, learning, and response.',
    perspective: 'OSCILL will keep prompts open and reflective around what draws your attention. This is a working perspective—not a permanent label.',
  },
];

const getInitials = (name) => {
  if (!name) return 'U';
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
};

const TraitSliderCard = ({ trait, onCommit }) => {
  const numeric = parseFloat(trait.value) || 0;
  const [val, setVal] = useState(numeric);
  const label = trait.label.replace(' (ML)', '').replace('(ML)', '').trim();

  useEffect(() => { setVal(parseFloat(trait.value) || 0); }, [trait.value]);

  return (
    <div className="prof-slider-card">
      <div className="prof-slider-head">
        <span className="prof-slider-name">{label}</span>
        <span className="prof-slider-val">{val.toFixed(1)} / 10</span>
      </div>
      <input
        type="range"
        min="0"
        max="10"
        step="0.1"
        value={val}
        aria-label={`Adjust ${label}`}
        className="prof-slider-range"
        onChange={(e) => setVal(parseFloat(e.target.value))}
        onMouseUp={() => onCommit(trait.id, val)}
        onTouchEnd={() => onCommit(trait.id, val)}
        onKeyUp={() => onCommit(trait.id, val)}
      />
    </div>
  );
};

const ProfileDetailsSection = ({ currentUser, artworks = [], onUserUpdate }) => {
  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState(currentUser?.name || '');
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [identities, setIdentities] = useState([]);
  const [activeTemplateId, setActiveTemplateId] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    setDisplayName(currentUser?.name || '');
  }, [currentUser?.name]);

  const artworksSig = artworkKey(artworks);

  useEffect(() => {
    let cancelled = false;
    identity.getProfileData()
      .then((res) => {
        if (cancelled) return;
        const withSliders = (res?.identities || []).filter((item) =>
          (item.traits || []).some((t) => (t.trait_type || t.type) === 'slider'),
        );
        setIdentities(withSliders);
        setActiveTemplateId((prev) =>
          withSliders.some((item) => item.id === prev) ? prev : (withSliders[0]?.id || ''),
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [artworksSig]);

  const flash = (msg, isError = false) => {
    if (isError) { setError(msg); setNotice(''); }
    else { setNotice(msg); setError(''); }
  };

  const saveName = async (e) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) { flash('Name cannot be empty.', true); return; }
    try {
      const res = await auth.updateProfile({ name: trimmed });
      if (res?.user) onUserUpdate?.(res.user);
      setEditingName(false);
      flash('Name updated.');
    } catch (err) {
      flash(err.message || 'Could not update name.', true);
    }
  };

  const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

  const pickAvatar = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      flash('Please select a JPG, PNG, WEBP, or GIF image.', true);
      return;
    }
    if (file.size > 2 * 1024 * 1024) { flash('Image must be smaller than 2MB.', true); return; }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setAvatarPreview(ev.target.result);
    reader.readAsDataURL(file);
    setError('');
  };

  const uploadAvatar = async () => {
    if (!avatarFile || uploading) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('avatar', avatarFile);
      const res = await auth.uploadAvatar(fd);
      if (res?.user) onUserUpdate?.(res.user);
      setAvatarFile(null);
      setAvatarPreview(null);
      flash('Photo updated.');
    } catch (err) {
      flash(err.message || 'Could not upload photo.', true);
    } finally {
      setUploading(false);
    }
  };

  const selectRole = async (role) => {
    if (savingRole || currentUser?.user_role === role) return;
    setSavingRole(true);
    try {
      await auth.setRole(role);
      onUserUpdate?.({ ...currentUser, user_role: role });
      flash('Perspective updated.');
    } catch (err) {
      flash(err.message || 'Could not update perspective.', true);
    } finally {
      setSavingRole(false);
    }
  };

  const commitSlider = async (traitId, value) => {
    try {
      const updated = await identity.updateTrait(traitId, { value: String(value) });
      setIdentities((prev) =>
        prev.map((item) => ({
          ...item,
          traits: item.traits.map((t) => (t.id === traitId ? { ...t, ...updated, value: String(value) } : t)),
        })),
      );
      flash('Trait intensity saved.');
    } catch (err) {
      flash(err.message || 'Could not update trait.', true);
    }
  };

  const activePersona = PERSONAS.find((p) => p.id === currentUser?.user_role) || PERSONAS[1];
  const avatarSrc = avatarPreview || normaliseImageUrl(currentUser?.avatar_url) || null;
  const activeIdentity = identities.find((i) => i.id === activeTemplateId) || identities[0] || null;
  const sliders = (activeIdentity?.traits || [])
    .filter((t) => (t.trait_type || t.type) === 'slider')
    .sort((a, b) => (parseFloat(b.value) || 0) - (parseFloat(a.value) || 0));

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Account · Profile</p>
        <h1 className="pg-title">Profile</h1>
        <p className="pg-lead">
          The personal details and perspective OSCILL uses to shape the language of your experience.
        </p>
      </header>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <div className="prof-fields">
        <div className="prof-field-row">
          <span className="prof-field-key">Name</span>
          <span className="prof-field-val prof-field-val--serif">{currentUser?.name || 'No name set'}</span>
          <div className="prof-field-actions">
            <Button variant="text" onClick={() => setEditingName((v) => !v)}>
              {editingName ? 'Close' : 'Edit'}
            </Button>
          </div>
        </div>

        {editingName && (
          <form className="prof-inline-form" onSubmit={saveName}>
            <input
              className="os-input"
              aria-label="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoFocus
            />
            <Button type="submit" size="sm">Save</Button>
            <Button variant="outline" size="sm" onClick={() => { setEditingName(false); setDisplayName(currentUser?.name || ''); }}>
              Cancel
            </Button>
          </form>
        )}

        <div className="prof-field-row">
          <span className="prof-field-key">Email</span>
          <span className="prof-field-val">{currentUser?.email || '—'}</span>
          <div className="prof-field-actions">
            <span className="prof-status-tag prof-status-tag--muted">
              {currentUser?.auth_provider === 'google' ? 'Google' : 'Email & password'}
            </span>
          </div>
        </div>

        <div className="prof-field-row">
          <span className="prof-field-key">Photo</span>
          <div className="prof-avatar-cell">
            <span className="prof-avatar">
              {avatarSrc ? <img src={avatarSrc} alt="Profile avatar" /> : getInitials(currentUser?.name)}
            </span>
          </div>
          <div className="prof-field-actions">
            {avatarFile && (
              <Button size="sm" onClick={uploadAvatar} disabled={uploading}>
                {uploading ? 'Saving…' : 'Save photo'}
              </Button>
            )}
            <Button variant="text" onClick={() => fileRef.current?.click()}>
              Change photo
            </Button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={pickAvatar} />
          </div>
        </div>
      </div>

      <section className="prof-section" aria-labelledby="prof-persona-heading">
        <p className="pg-kicker">Persona</p>
        <h2 id="prof-persona-heading" className="prof-section-title">Choose the perspective that feels useful now.</h2>
        <p className="pg-lead">
          Changing persona adjusts prompts and language. It does not delete artwork, reflections,
          feedback, Identity history, or learned patterns.
        </p>

        <div className="prof-persona-list" role="radiogroup" aria-label="Persona">
          {PERSONAS.map((p) => (
            <SelectRow
              key={p.id}
              title={p.title}
              description={p.description}
              selected={currentUser?.user_role === p.id}
              disabled={savingRole}
              onSelect={() => selectRole(p.id)}
            />
          ))}
        </div>

        <div className="prof-callout">
          <p className="pg-kicker">Current perspective · {activePersona.title}</p>
          <p>{activePersona.perspective}</p>
        </div>
      </section>

      {sliders.length > 0 && (
        <section className="prof-section" aria-labelledby="prof-sliders-heading">
          <p className="pg-kicker">Trait intensities</p>
          <h2 id="prof-sliders-heading" className="prof-section-title">Fine-tune scored dimensions.</h2>
          <p className="pg-lead">Adjust how strongly each dimension reflects your perspective.</p>

          {identities.length > 1 && (
            <div style={{ marginTop: 'var(--sp-4)' }}>
              <ChipGroup
                ariaLabel="Select artwork for trait sliders"
                options={identities.map((i, idx) => {
                  const artTitle = artworks.find((a) => a.id === i.artwork_id)?.title || i.title;
                  const ver = i.version != null ? `v${i.version}` : `#${idx + 1}`;
                  return { value: i.id, label: artTitle || `Identity ${ver}` };
                })}
                value={activeTemplateId}
                onChange={setActiveTemplateId}
              />
            </div>
          )}

          <div className="prof-slider-grid">
            {sliders.map((t) => (
              <TraitSliderCard key={t.id} trait={t} onCommit={commitSlider} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

const Profile = ({
  section = 'profile',
  currentUser,
  artworks = [],
  initialArtworkId = null,
  onUserUpdate,
  onNavigate,
  onLogout,
}) => {
  const renderSection = () => {
    switch (section) {
      case 'profile-account':
        return <AccountSection currentUser={currentUser} onLogout={onLogout} />;
      case 'profile-preferences':
        return <PreferencesSection currentUser={currentUser} onUserUpdate={onUserUpdate} />;
      case 'profile-privacy':
        return (
          <PrivacySection
            currentUser={currentUser}
            onUserUpdate={onUserUpdate}
            onNavigate={onNavigate}
            onLogout={onLogout}
          />
        );
      case 'profile-ai':
        return (
          <AiDataSection
            currentUser={currentUser}
            onUserUpdate={onUserUpdate}
            onNavigate={onNavigate}
            onLogout={onLogout}
          />
        );
      case 'profile-collections':
        return <CollectionsSection artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
      case 'profile-timeline':
        return <TimelinePage artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
      case 'profile-compare':
        return <ComparisonPage artworks={artworks} currentUser={currentUser} onNavigate={onNavigate} />;
      case 'profile-reflections':
        return (
          <Reflections
            onNavigate={onNavigate}
            currentUser={currentUser}
            artworks={artworks}
            initialArtworkId={initialArtworkId}
          />
        );
      default:
        return <ProfileDetailsSection currentUser={currentUser} artworks={artworks} onUserUpdate={onUserUpdate} />;
    }
  };

  return (
    <div className="pg prof">
      <nav className="prof-nav" aria-label="Profile and archive navigation">
        <div className="prof-nav-group">
          <p className="pg-kicker">Profile / account</p>
          <div className="prof-nav-list">
            {CORE_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`prof-nav-btn${section === item.id ? ' prof-nav-btn--active' : ''}`}
                aria-current={section === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span>{item.label}</span>
                <span className="prof-nav-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>

        <div className="prof-nav-group">
          <p className="pg-kicker">Your archive</p>
          <div className="prof-nav-list">
            {ARCHIVE_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`prof-nav-btn${section === item.id ? ' prof-nav-btn--active' : ''}`}
                aria-current={section === item.id ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span>{item.label}</span>
                <span className="prof-nav-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>

        <div className="prof-logout-wrap">
          <Button variant="outline" block onClick={onLogout}>Log out</Button>
        </div>
      </nav>

      <nav className="prof-mobile-nav" aria-label="Profile and archive tabs">
        <p className="pg-kicker">Profile / account</p>
        <div className="prof-tabs prof-tabs--5">
          {CORE_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`prof-tab${section === item.id ? ' prof-tab--active' : ''}`}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.short}
            </button>
          ))}
        </div>
        <div className="prof-tabs prof-tabs--4">
          {ARCHIVE_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`prof-tab${section === item.id ? ' prof-tab--active' : ''}`}
              aria-current={section === item.id ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.short}
            </button>
          ))}
        </div>
      </nav>

      <section className="prof-body">{renderSection()}</section>
    </div>
  );
};

export default Profile;

import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { Button, SettingsRow, Toggle } from '../../components/ui/index.js';

const PrivacySection = ({ currentUser, onUserUpdate, onNavigate, onLogout }) => {
  const [privacy, setPrivacy] = useState({
    profile_visibility: 'private',
    analytics: true,
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (currentUser?.privacy_settings) {
      setPrivacy((prev) => ({ ...prev, ...currentUser.privacy_settings }));
    }
  }, [currentUser]);

  const updatePrivacy = async (key, value) => {
    const previous = privacy;
    const next = { ...privacy, [key]: value };
    setPrivacy(next);
    setError('');
    setNotice('');
    try {
      const res = await auth.updatePreferences({ privacy_settings: next });
      if (res?.user) onUserUpdate?.(res.user);
      setNotice('Privacy settings updated.');
    } catch (err) {
      setPrivacy(previous);
      setError(err.message || 'Could not update privacy settings.');
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError('');
    try {
      await auth.deleteAccount();
      setConfirmDelete(false);
      onLogout();
    } catch (err) {
      setError(err.message || 'Could not delete account.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const isPrivate = privacy.profile_visibility !== 'public';

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Profile / account</p>
        <h1 className="pg-title">Privacy</h1>
        <p className="pg-lead">
          Your personal reflections, emotional responses, artwork history, conversations, and evolving
          Identity information are private by default.
        </p>
      </header>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <SettingsRow
        title="Private account / personal archive"
        description={
          isPrivate
            ? 'Only you can view your archive and Identity. Public visibility is off.'
            : 'Profile visibility is currently set to public.'
        }
        action={
          <Toggle
            checked={isPrivate}
            onChange={(checked) => updatePrivacy('profile_visibility', checked ? 'private' : 'public')}
            ariaLabel="Private account"
          />
        }
      />

      <SettingsRow
        title="Conversation and reflection history"
        description="Stored privately so you can revisit past conversations and reflections."
        action={
          <div className="prof-link-row">
            <Button variant="text" onClick={() => onNavigate('chat')}>Conversations →</Button>
            <Button variant="text" onClick={() => onNavigate('profile-reflections')}>Reflections →</Button>
          </div>
        }
      />

      <SettingsRow
        title="Usage analytics"
        description="Help improve OSCILL with anonymous usage signals."
        action={
          <Toggle
            checked={!!privacy.analytics}
            onChange={(checked) => updatePrivacy('analytics', checked)}
            ariaLabel="Usage analytics"
          />
        }
      />

      <SettingsRow
        title="Delete account and personal data"
        description="Remove your account, archive, conversations, reflections, and Identity information."
        danger
        action={<Button variant="text" onClick={() => setConfirmDelete(true)}>Review deletion</Button>}
      />

      <ConfirmModal
        isOpen={confirmDelete}
        title="Delete account?"
        message="This permanently removes your account, artworks, reflections, and stored data. This action cannot be undone."
        confirmLabel={deleting ? 'Deleting…' : 'Delete account'}
        cancelLabel="Cancel"
        onConfirm={handleDelete}
        onCancel={() => { if (!deleting) setConfirmDelete(false); }}
        danger
      />
    </div>
  );
};

export default PrivacySection;

import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { Button, SettingsRow, Toggle } from '../../components/ui/index.js';

const PrivacySection = ({ currentUser, onUserUpdate, onNavigate, onLogout }) => {
  const [privacy, setPrivacy] = useState({
    profile_visibility: 'private',
    analytics: true,
  });
  const [aiSettings, setAiSettings] = useState({
    ai_memory: true,
    personalization: true,
    save_chat_history: true,
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [clearScope, setClearScope] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (currentUser?.privacy_settings) {
      setPrivacy((prev) => ({ ...prev, ...currentUser.privacy_settings }));
    }
    if (currentUser?.ai_settings) {
      setAiSettings((prev) => ({ ...prev, ...currentUser.ai_settings }));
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

  const updateAi = async (key, value) => {
    const previous = aiSettings;
    const next = { ...aiSettings, [key]: value };
    setAiSettings(next);
    setError('');
    setNotice('');
    try {
      const res = await auth.updatePreferences({ ai_settings: next });
      if (res?.user) onUserUpdate?.(res.user);
      setNotice('Privacy settings updated.');
    } catch (err) {
      setAiSettings(previous);
      setError(err.message || 'Could not update privacy settings.');
    }
  };

  const handleClearScope = async () => {
    if (!clearScope || deleting) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await auth.deleteData(clearScope);
      setNotice(
        clearScope === 'chat'
          ? 'Conversation history cleared.'
          : clearScope === 'reflections'
            ? 'Reflection history cleared.'
            : 'AI memory cleared.'
      );
      setClearScope(null);
    } catch (err) {
      setError(err.message || 'Could not clear history.');
      setClearScope(null);
    } finally {
      setDeleting(false);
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
        description="Stored privately so you can revisit past conversations and reflections, or clear them anytime."
        action={
          <div className="prof-link-row">
            <Button variant="text" onClick={() => onNavigate('chat')}>Conversations →</Button>
            <Button variant="text" onClick={() => setClearScope('chat')}>Clear chats</Button>
            <Button variant="text" onClick={() => setClearScope('reflections')}>Clear reflections</Button>
          </div>
        }
      />

      <SettingsRow
        title="AI memory and personalization"
        description="Use your saved reflections and confirmed traits to personalize OSCILL responses."
        action={
          <Toggle
            checked={!!aiSettings.ai_memory}
            onChange={(checked) => updateAi('ai_memory', checked)}
            ariaLabel="AI memory and personalization"
          />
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
        isOpen={!!clearScope}
        title={clearScope === 'chat' ? 'Clear conversation history?' : 'Clear reflection history?'}
        message={
          clearScope === 'chat'
            ? 'This permanently removes your saved chat threads and messages. Your artworks and Identity remain intact.'
            : 'This permanently removes your saved reflections. Your artworks remain in your archive.'
        }
        confirmLabel={deleting ? 'Clearing…' : 'Clear history'}
        cancelLabel="Cancel"
        onConfirm={handleClearScope}
        onCancel={() => { if (!deleting) setClearScope(null); }}
        danger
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

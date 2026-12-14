import { useState } from 'react';
import { auth } from '../../api.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { Button, Field, SettingsRow } from '../../components/ui/index.js';

const AccountSection = ({ currentUser, onLogout }) => {
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [passwordData, setPasswordData] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isGoogleUser = currentUser?.auth_provider === 'google';

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    if (passwordData.newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      return;
    }
    setPasswordLoading(true);
    try {
      await auth.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setShowPasswordForm(false);
      setNotice('Password updated.');
    } catch (err) {
      setPasswordError(err.message || 'Could not update password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const data = await auth.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `oscill-archive-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotice('Archive exported as JSON.');
    } catch (err) {
      setError(err.message || 'Could not export data.');
    } finally {
      setExporting(false);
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

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Profile / account</p>
        <h1 className="pg-title">Account</h1>
        <p className="pg-lead">Essential account access and a clear route to your information.</p>
      </header>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <SettingsRow
        title="Email"
        description={currentUser?.email || 'No email on file'}
        action={<span className="prof-status-tag prof-status-tag--muted">{isGoogleUser ? 'Google' : 'Email & password'}</span>}
      />

      <SettingsRow
        title="Password and security"
        description={
          isGoogleUser
            ? 'Password and sign-in security are managed by your Google account.'
            : 'Update the password you use to sign in to OSCILL.'
        }
        action={
          isGoogleUser ? (
            <span className="prof-status-tag prof-status-tag--muted">Managed by Google</span>
          ) : (
            <Button variant="text" onClick={() => { setShowPasswordForm((v) => !v); setPasswordError(''); }}>
              {showPasswordForm ? 'Close' : 'Manage'}
            </Button>
          )
        }
      >
        {showPasswordForm && !isGoogleUser && (
          <form className="prof-stack-form" onSubmit={handlePasswordChange}>
            <Field
              title="Current password"
              type="password"
              value={passwordData.currentPassword}
              onChange={(e) => setPasswordData((p) => ({ ...p, currentPassword: e.target.value }))}
              required
            />
            <Field
              title="New password"
              type="password"
              hint="At least 8 characters"
              value={passwordData.newPassword}
              onChange={(e) => setPasswordData((p) => ({ ...p, newPassword: e.target.value }))}
              minLength={8}
              required
            />
            <Field
              title="Confirm new password"
              type="password"
              value={passwordData.confirmPassword}
              onChange={(e) => setPasswordData((p) => ({ ...p, confirmPassword: e.target.value }))}
              minLength={8}
              required
            />
            {passwordError && <p className="pg-error" role="alert">{passwordError}</p>}
            <div className="prof-form-actions">
              <Button type="submit" size="sm" disabled={passwordLoading}>
                {passwordLoading ? 'Updating…' : 'Update password'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => { setShowPasswordForm(false); setPasswordError(''); }}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </SettingsRow>

      <SettingsRow
        title="Export full archive"
        description="Download your complete archive as JSON — profile, artworks, collections, reflections, Identity history, notes, and conversations."
        action={
          <Button variant="text" onClick={handleExport} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Download JSON'}
          </Button>
        }
      />

      <SettingsRow
        title="Delete account and personal data"
        description="Permanently delete your account, artworks, and stored reflections. This cannot be undone."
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

export default AccountSection;

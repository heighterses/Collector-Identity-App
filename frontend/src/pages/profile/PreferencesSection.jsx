import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import { SettingsRow, Toggle } from '../../components/ui/index.js';

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'zh', label: '中文' },
];

const TIMEZONES = [
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'Eastern (ET)' },
  { value: 'America/Chicago', label: 'Central (CT)' },
  { value: 'America/Denver', label: 'Mountain (MT)' },
  { value: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { value: 'Europe/London', label: 'London (GMT)' },
  { value: 'Europe/Paris', label: 'Paris (CET)' },
  { value: 'Europe/Berlin', label: 'Berlin (CET)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST)' },
  { value: 'Asia/Shanghai', label: 'Shanghai (CST)' },
  { value: 'Asia/Seoul', label: 'Seoul (KST)' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST)' },
];

const PreferencesSection = ({ currentUser, onUserUpdate }) => {
  const [language, setLanguage] = useState(currentUser?.language || 'en');
  const [timezone, setTimezone] = useState(currentUser?.timezone || 'UTC');
  const [notifications, setNotifications] = useState({
    email_notifications: true,
    push_notifications: false,
    marketing_emails: false,
  });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (currentUser?.language) setLanguage(currentUser.language);
    if (currentUser?.timezone) setTimezone(currentUser.timezone);
    if (currentUser?.notification_settings) {
      setNotifications((prev) => ({ ...prev, ...currentUser.notification_settings }));
    }
  }, [currentUser]);

  const flash = (msg, isError = false) => {
    if (isError) { setError(msg); setNotice(''); }
    else { setNotice(msg); setError(''); }
  };

  const updateNotif = async (key, value) => {
    const previous = notifications;
    const next = { ...notifications, [key]: value };
    setNotifications(next);
    try {
      const res = await auth.updatePreferences({ notification_settings: next });
      if (res?.user) onUserUpdate?.(res.user);
      flash('Preferences updated.');
    } catch (err) {
      setNotifications(previous);
      flash(err.message || 'Could not update preferences.', true);
    }
  };

  const updateProfileField = async (patch, label) => {
    try {
      const res = await auth.updateProfile(patch);
      if (res?.user) onUserUpdate?.(res.user);
      flash(`${label} updated.`);
    } catch (err) {
      flash(err.message || `Could not update ${label.toLowerCase()}.`, true);
    }
  };

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Profile / account</p>
        <h1 className="pg-title">Preferences</h1>
        <p className="pg-lead">A small set of choices for how OSCILL communicates and paces reflection.</p>
      </header>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <SettingsRow
        title="Reflection pacing"
        description="Offer a reflective prompt after each completed artwork entry."
        action={<span className="prof-status-tag">After each artwork</span>}
      />

      <SettingsRow
        title="Email communication"
        description="Receive occasional reminders and important account updates via email."
        action={
          <Toggle
            checked={!!notifications.email_notifications}
            onChange={(v) => updateNotif('email_notifications', v)}
            ariaLabel="Email communication"
          />
        }
      />

      <SettingsRow
        title="Push notifications"
        description="Receive notifications in your browser when activity completes."
        action={
          <Toggle
            checked={!!notifications.push_notifications}
            onChange={(v) => updateNotif('push_notifications', v)}
            ariaLabel="Push notifications"
          />
        }
      />

      <SettingsRow
        title="Marketing emails"
        description="Receive product updates and announcements by email."
        action={
          <Toggle
            checked={!!notifications.marketing_emails}
            onChange={(v) => updateNotif('marketing_emails', v)}
            ariaLabel="Marketing emails"
          />
        }
      />

      <SettingsRow
        title="Language"
        description="Used to format dates and labels across your archive."
        action={
          <select
            className="os-input prof-select"
            aria-label="Language"
            value={language}
            onChange={(e) => { setLanguage(e.target.value); updateProfileField({ language: e.target.value }, 'Language'); }}
          >
            {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </select>
        }
      />

      <SettingsRow
        title="Timezone"
        description="Used to display timestamps on your artworks and timeline."
        action={
          <select
            className="os-input prof-select"
            aria-label="Timezone"
            value={timezone}
            onChange={(e) => { setTimezone(e.target.value); updateProfileField({ timezone: e.target.value }, 'Timezone'); }}
          >
            {TIMEZONES.map((tz) => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
          </select>
        }
      />

      <SettingsRow
        title="Display preference"
        description="OSCILL currently uses a calm dark museum-editorial presentation."
        action={<span className="prof-status-tag">Dark</span>}
      />
    </div>
  );
};

export default PreferencesSection;

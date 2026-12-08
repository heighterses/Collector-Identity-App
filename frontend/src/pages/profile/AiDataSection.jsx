import { Button, SettingsRow } from '../../components/ui/index.js';

/**
 * AI / data preferences. Granular AI personalization toggles and selective
 * history/memory deletion endpoints do not exist in the backend yet, so this
 * view truthfully explains current behavior and provides the real Logout action
 * from the design frame rather than rendering no-op controls.
 */
const AiDataSection = ({ currentUser, onNavigate, onLogout }) => {
  const isPublic = currentUser?.privacy_settings?.profile_visibility === 'public';

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Profile / account</p>
        <h1 className="pg-title">AI / data preferences</h1>
        <p className="pg-lead">
          OSCILL uses your saved artworks, reflections, and confirmed traits to ground prompts and
          conversations across your archive.
        </p>
      </header>

      <SettingsRow
        title="Archive & reflection context"
        description="Reflections and conversations draw on your saved artworks and confirmed identity traits. Individual artworks and reflections can be refined or deleted anytime."
        action={<span className="prof-status-tag">Active</span>}
      />

      <SettingsRow
        title="Profile visibility"
        description={
          isPublic
            ? 'Your profile visibility is set to public in Privacy settings.'
            : 'Your archive is stored privately for your own study and is not shared with other users.'
        }
        action={
          <span className={`prof-status-tag${isPublic ? '' : ' prof-status-tag--muted'}`}>
            {isPublic ? 'Public' : 'Not shared'}
          </span>
        }
      />

      <SettingsRow
        title="Manage artworks and reflections"
        description="Remove individual artworks or revisit saved reflections and timeline notes."
        action={
          <div className="prof-link-row">
            <Button variant="text" onClick={() => onNavigate('my-artwork')}>Artwork →</Button>
            <Button variant="text" onClick={() => onNavigate('profile-reflections')}>Reflections →</Button>
          </div>
        }
      />

      <SettingsRow
        title="Logout"
        description="End this session on this device. Your account and data will remain unchanged."
        action={<Button arrow onClick={onLogout}>Logout</Button>}
      />
    </div>
  );
};

export default AiDataSection;

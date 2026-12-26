import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import ConfirmModal from '../../components/ConfirmModal.jsx';
import { Button, SelectRow, SettingsRow, Toggle } from '../../components/ui/index.js';

const DEFAULT_AI = {
  ai_memory: true,
  personalization: true,
  save_chat_history: true,
  ai_provider: 'hybrid_openai_deepseek',
};

const FALLBACK_PROVIDERS = [
  {
    id: 'ollama',
    title: 'Local / Offline (Ollama)',
    description: 'Runs privately on your machine using gemma3:4b for both vision reflections and text chat.',
    vision_model: 'gemma3:4b',
    text_model: 'gemma3:4b',
    configured: true,
    missing_keys: [],
  },
  {
    id: 'openai',
    title: 'OpenAI (GPT-4o)',
    description: 'Uses gpt-4o for image reflections and gpt-4o-mini for chat, identity extraction, and refinements.',
    vision_model: 'gpt-4o',
    text_model: 'gpt-4o-mini',
    configured: false,
    missing_keys: ['OPENAI_API_KEY'],
  },
  {
    id: 'claude',
    title: 'Claude (Anthropic)',
    description: "Uses Anthropic's lower-priced multimodal claude-haiku-5-5 for both vision reflections and text chat.",
    vision_model: 'claude-haiku-5-5',
    text_model: 'claude-haiku-5-5',
    configured: false,
    missing_keys: ['ANTHROPIC_API_KEY'],
  },
  {
    id: 'hybrid_openai_deepseek',
    title: 'Hybrid (OpenAI Vision + DeepSeek Text)',
    description: 'Uses OpenAI gpt-4o whenever an image is analyzed and DeepSeek deepseek-chat for all text tasks.',
    vision_model: 'gpt-4o',
    text_model: 'deepseek-chat',
    configured: false,
    missing_keys: ['OPENAI_API_KEY', 'DEEPSEEK_API_KEY'],
  },
];

const DELETE_SCOPES = {
  chat: {
    title: 'Clear conversation history?',
    message: 'This permanently deletes all general and artwork chat conversations. Your artworks, reflections, and Identity traits remain untouched.',
    confirmLabel: 'Clear conversations',
    successMessage: 'Conversation history cleared.',
  },
  reflections: {
    title: 'Clear reflection history?',
    message: 'This permanently removes all saved artwork reflections. Your uploaded artworks remain in your archive and you can generate new reflections anytime.',
    confirmLabel: 'Clear reflections',
    successMessage: 'Reflection history cleared.',
  },
  memory: {
    title: 'Clear AI memory and Identity history?',
    message: 'This permanently clears learned traits, Identity templates, saved snapshots, notes, and feedback history. Your artworks and reflections stay in your archive.',
    confirmLabel: 'Clear AI memory',
    successMessage: 'AI memory and Identity history cleared.',
  },
};

const AiDataSection = ({ currentUser, onUserUpdate, onNavigate, onLogout }) => {
  const [aiSettings, setAiSettings] = useState({
    ...DEFAULT_AI,
    ...(currentUser?.ai_settings || {}),
  });
  const [providers, setProviders] = useState(FALLBACK_PROVIDERS);
  const [savingProvider, setSavingProvider] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [deleteScope, setDeleteScope] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (currentUser?.ai_settings) {
      setAiSettings({ ...DEFAULT_AI, ...currentUser.ai_settings });
    }
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    auth.getAiProviders()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res?.providers) && res.providers.length) {
          setProviders(res.providers);
        }
        if (res?.active_provider) {
          setAiSettings((prev) => ({ ...prev, ai_provider: res.active_provider }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const updateAiSetting = async (key, value, successMsg = 'AI preferences updated.') => {
    const previous = aiSettings;
    const next = { ...aiSettings, [key]: value };
    setAiSettings(next);
    setError('');
    setNotice('');
    try {
      const res = await auth.updatePreferences({ ai_settings: next });
      if (res?.user) onUserUpdate?.(res.user);
      setNotice(successMsg);
    } catch (err) {
      setAiSettings(previous);
      setError(err.message || 'Could not update AI preferences.');
    }
  };

  const selectProvider = async (providerId) => {
    if (savingProvider || aiSettings.ai_provider === providerId) return;
    setSavingProvider(true);
    try {
      const chosen = providers.find((p) => p.id === providerId);
      const msg = chosen?.configured
        ? `Switched AI model to ${chosen.title}.`
        : `Selected ${chosen?.title || providerId}. Add ${chosen?.missing_keys?.join(' & ')} in .env to activate.`;
      await updateAiSetting('ai_provider', providerId, msg);
    } finally {
      setSavingProvider(false);
    }
  };

  const confirmSelectiveDelete = async () => {
    if (!deleteScope || deleting) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await auth.deleteData(deleteScope);
      setNotice(DELETE_SCOPES[deleteScope]?.successMessage || 'History cleared.');
      setDeleteScope(null);
    } catch (err) {
      setError(err.message || 'Could not clear selected data.');
      setDeleteScope(null);
    } finally {
      setDeleting(false);
    }
  };

  const modalConfig = deleteScope ? DELETE_SCOPES[deleteScope] : null;
  const activeProvider = providers.find((p) => p.id === aiSettings.ai_provider) || providers[0];

  return (
    <div>
      <header className="prof-head">
        <p className="pg-kicker">Profile / account</p>
        <h1 className="pg-title">AI / data preferences</h1>
        <p className="pg-lead">
          Choose which AI model powers reflections and chat, and control how OSCILL uses your
          saved artworks, reflections, and confirmed traits across your archive.
        </p>
      </header>

      {notice && <p className="prof-notice" role="status">{notice}</p>}
      {error && <p className="pg-error" role="alert">{error}</p>}

      <section className="prof-section" aria-labelledby="prof-provider-heading">
        <p className="pg-kicker">AI model provider</p>
        <h2 id="prof-provider-heading" className="prof-section-title">Choose how OSCILL reads and responds.</h2>
        <p className="pg-lead">
          Switch between local offline models and cloud APIs anytime. Your archive, embeddings, and
          Identity history stay intact across providers.
        </p>

        <div className="prof-persona-list" role="radiogroup" aria-label="AI model provider">
          {providers.map((p) => {
            const statusSuffix = p.configured
              ? ' · Ready'
              : ` · Needs ${p.missing_keys.join(' + ')} in .env`;
            return (
              <SelectRow
                key={p.id}
                title={p.title}
                description={`${p.description} (Vision: ${p.vision_model} · Text: ${p.text_model}${statusSuffix})`}
                selected={aiSettings.ai_provider === p.id}
                disabled={savingProvider}
                onSelect={() => selectProvider(p.id)}
              />
            );
          })}
        </div>

        {activeProvider && (
          <div className="prof-callout">
            <p className="pg-kicker">
              Active model · {activeProvider.title} ({activeProvider.configured ? 'Ready' : 'API key required'})
            </p>
            <p>
              Vision: {activeProvider.vision_model} · Text &amp; chat: {activeProvider.text_model}.
              {!activeProvider.configured && activeProvider.missing_keys?.length > 0
                ? ` Add ${activeProvider.missing_keys.join(' and ')} to your backend .env file to use this provider.`
                : ' All new reflections, identity extractions, and chat turns will use this setup.'}
            </p>
          </div>
        )}
      </section>

      <SettingsRow
        title="AI memory across your archive"
        description="Allow OSCILL to reference your confirmed traits, past reflections, and collection patterns during conversations."
        action={
          <Toggle
            checked={!!aiSettings.ai_memory}
            onChange={(checked) => updateAiSetting('ai_memory', checked)}
            ariaLabel="AI memory across your archive"
          />
        }
      />

      <SettingsRow
        title="Personalized responses"
        description="Tailor chat replies and follow-up suggestions to your evolving traits instead of generic observations."
        action={
          <Toggle
            checked={!!aiSettings.personalization}
            onChange={(checked) => updateAiSetting('personalization', checked)}
            ariaLabel="Personalized responses"
          />
        }
      />

      <SettingsRow
        title="Save conversation history"
        description="Keep your general and artwork chat threads saved in your private archive between sessions."
        action={
          <Toggle
            checked={!!aiSettings.save_chat_history}
            onChange={(checked) => updateAiSetting('save_chat_history', checked)}
            ariaLabel="Save conversation history"
          />
        }
      />

      <SettingsRow
        title="Clear conversation history"
        description="Delete all general and artwork chat threads while keeping your artworks and Identity intact."
        danger
        action={
          <Button variant="text" onClick={() => setDeleteScope('chat')}>
            Clear chats
          </Button>
        }
      />

      <SettingsRow
        title="Clear reflection history"
        description="Remove all saved artwork reflections. Your uploaded artworks remain in your library."
        danger
        action={
          <Button variant="text" onClick={() => setDeleteScope('reflections')}>
            Clear reflections
          </Button>
        }
      />

      <SettingsRow
        title="Clear AI memory"
        description="Reset learned traits, Identity snapshots, notes, and feedback history without deleting your artworks."
        danger
        action={
          <Button variant="text" onClick={() => setDeleteScope('memory')}>
            Clear memory
          </Button>
        }
      />
      <SettingsRow
        title="Manage artworks and reflections"
        description="Remove individual artworks or revisit saved reflections and timeline notes."
        action={
          <div className="prof-link-row">
            <Button variant="text" onClick={() => onNavigate('my-artwork')}>Artworks →</Button>
            <Button variant="text" onClick={() => onNavigate('archives-reflections')}>Reflections →</Button>
          </div>
        }
      />

      <SettingsRow
        title="Logout"
        description="End this session on this device. Your account and data will remain unchanged."
        action={<Button arrow onClick={onLogout}>Logout</Button>}
      />
      <ConfirmModal
        isOpen={!!modalConfig}
        title={modalConfig?.title || ''}
        message={modalConfig?.message || ''}
        confirmLabel={deleting ? 'Clearing…' : (modalConfig?.confirmLabel || 'Clear')}
        cancelLabel="Cancel"
        onConfirm={confirmSelectiveDelete}
        onCancel={() => { if (!deleting) setDeleteScope(null); }}
        danger
      />
    </div>
  );
};

export default AiDataSection;
